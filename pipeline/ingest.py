"""MotionStudio Phase 1 CLI entrypoint: audio mastering, smart-cut EDL, and telemetry export."""

from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
from dataclasses import replace
from pathlib import Path
from typing import Any, Optional

try:
    from .audio_dsp import (
        downsample_wav,
        extract_mono_wav,
        master_audio,
        probe_media,
        verify_and_trim_master_loudness,
    )
    from .color_grade import (
        GRADE_PRESETS,
        build_grade_filtergraph,
        load_grade_overrides,
        resolve_grade_spec,
    )
    from .smart_cut import (
        build_edit_decision_list,
        detect_speech_vad,
        parse_exclude_ranges,
        render_smart_cut_audio,
        render_smart_cut_video,
        transcribe_words,
    )
    from .telemetry import compile_telemetry
    from .tts_adapter import get_tts_backend
    from .vision import run_vision_pipeline
except ImportError:
    from audio_dsp import (
        downsample_wav,
        extract_mono_wav,
        master_audio,
        probe_media,
        verify_and_trim_master_loudness,
    )
    from color_grade import (
        GRADE_PRESETS,
        build_grade_filtergraph,
        load_grade_overrides,
        resolve_grade_spec,
    )
    from smart_cut import (
        build_edit_decision_list,
        detect_speech_vad,
        parse_exclude_ranges,
        render_smart_cut_audio,
        render_smart_cut_video,
        transcribe_words,
    )
    from telemetry import compile_telemetry
    from tts_adapter import get_tts_backend
    from vision import run_vision_pipeline


def _parse_bool(value: str) -> bool:
    norm = value.strip().lower()
    if norm in {"true", "1", "yes", "y", "on"}:
        return True
    if norm in {"false", "0", "no", "n", "off"}:
        return False
    raise argparse.ArgumentTypeError(f"Expected boolean <true|false>, got: {value!r}")


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9-]+", "-", name.lower()).strip("-")
    return slug or "ingest"


def _detect_public_root(repo_root: Path) -> Optional[Path]:
    engine_public = repo_root / "motion-engine" / "public"
    if engine_public.is_dir():
        return engine_public
    root_public = repo_root / "public"
    if root_public.is_dir():
        return root_public
    return None


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="ingest.py",
        description="MotionStudio Phase 1: broadcast audio mastering, smart-cut EDL, and telemetry compiler.",
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=None,
        help="Path to raw talking-head video (.mp4/.mov) or voiceover audio (.wav/.mp3/.m4a).",
    )
    parser.add_argument(
        "--tts-text",
        type=str,
        default=None,
        help="Optional narration text to synthesize via tts_adapter in --mode voiceover / --profile narrative-vo when --input is omitted.",
    )
    parser.add_argument(
        "--scratch-tts",
        nargs="?",
        const="__USE_TTS_TEXT__",
        default=None,
        help="Optional scratch narration text to synthesize via tts_adapter.py (or flag using --tts-text).",
    )
    parser.add_argument(
        "--tts-backend",
        choices=["auto", "kokoro", "edge-tts", "windows-sapi"],
        default="auto",
        help="TTS backend when --tts-text or --scratch-tts is used (default: auto).",
    )
    parser.add_argument(
        "--tts-voice",
        type=str,
        default=None,
        help="Optional voice identifier for --tts-backend.",
    )
    parser.add_argument(
        "--slug",
        type=str,
        default=None,
        help="Optional output project slug (default: derived from input filename or TTS prompt).",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help="Output directory (default: motion-engine/public/ingest/<slug>).",
    )
    parser.add_argument("--fps", type=int, default=30, help="Target constant frame rate (default: 30).")
    parser.add_argument(
        "--profile",
        choices=["creator-cam", "narrative-vo"],
        default="creator-cam",
        help="Pipeline profile: creator-cam (default talking-head spine) or narrative-vo (breath-preserving audio/VO spine).",
    )
    parser.add_argument(
        "--mode",
        choices=["talking-head", "voiceover"],
        default="talking-head",
        help="Pipeline mode: talking-head or voiceover (default: talking-head).",
    )
    parser.add_argument(
        "--denoise",
        choices=["auto", "onnx", "ffmpeg", "off", "deepfilter"],
        default="auto",
        help="Vocal denoise engine (default: auto).",
    )
    parser.add_argument(
        "--denoise-mix",
        type=float,
        default=0.88,
        help="Wet/dry neural denoise blend ratio in [0.0, 1.0] (default: 0.88).",
    )
    parser.add_argument(
        "--onnx-model",
        type=str,
        default="dpdfnet2-48k",
        help="ONNX speech enhancement model alias (dpdfnet2-48k, gtcrn) or path to .onnx file.",
    )
    parser.add_argument(
        "--cut-silence",
        type=_parse_bool,
        default=True,
        help="Remove dead air pauses exceeding --max-pause-ms <true|false> (default: true).",
    )
    parser.add_argument(
        "--cut-fillers",
        type=_parse_bool,
        default=True,
        help="Remove isolated filler words (um/uh/er) <true|false> (default: true).",
    )
    parser.add_argument(
        "--no-auto-cut",
        action="store_true",
        help="Disable automatic silence & filler cutting to preserve natural narrative pauses (still honors --exclude-ranges).",
    )
    parser.add_argument(
        "--max-pause-ms",
        type=int,
        default=None,
        help="Maximum natural pause kept intact in ms (default: 350 for creator-cam, 900 for narrative-vo).",
    )
    parser.add_argument(
        "--pad-lead-ms",
        type=int,
        default=90,
        help="Leading breath padding before kept speech in ms (default: 90).",
    )
    parser.add_argument(
        "--pad-tail-ms",
        type=int,
        default=110,
        help="Trailing breath padding after kept speech in ms (default: 110).",
    )
    parser.add_argument(
        "--crossfade-ms",
        type=int,
        default=15,
        help="Triangular audio crossfade duration at cut boundaries in ms (default: 15).",
    )
    parser.add_argument(
        "--whisper-model",
        choices=["base.en", "small.en", "tiny.en"],
        default="base.en",
        help="faster-whisper English alignment model (default: base.en).",
    )
    parser.add_argument(
        "--max-caption-words",
        type=int,
        default=4,
        help="Maximum words per caption beat (default: 4).",
    )
    parser.add_argument(
        "--target-lufs",
        type=float,
        default=-14.0,
        help="Target EBU R128 integrated loudness in LUFS (default: -14).",
    )
    parser.add_argument(
        "--exclude-ranges",
        type=str,
        default=None,
        help="Comma-separated raw ms ranges to drop (e.g. '1200-3400,15000-17500').",
    )
    parser.add_argument(
        "--grade-preset",
        choices=["none", *GRADE_PRESETS.keys()],
        default="none",
        help="Optional deterministic FFmpeg color grade preset (default: none).",
    )
    parser.add_argument(
        "--grade-json",
        type=str,
        default=None,
        help="Optional grade override JSON file path or inline JSON string.",
    )
    parser.add_argument(
        "--hflip",
        action="store_true",
        help="Horizontally un-mirror selfie/front-camera video during ingest.",
    )
    parser.add_argument(
        "--extract-vision",
        type=_parse_bool,
        default=False,
        help="Run Phase 3 ONNX RVM alpha matting + 10Hz face tracking on final master_video.mp4 <true|false> (default: false).",
    )
    parser.add_argument(
        "--vision-max-side",
        type=int,
        default=720,
        help="Max long-edge resolution for RVM matting when --extract-vision is enabled (default: 720).",
    )
    return parser


def run_ingest(args: argparse.Namespace) -> dict[str, Any]:
    """Execute the full Phase 1 pipeline and return the compiled studio_telemetry dict."""
    profile = getattr(args, "profile", "creator-cam") or "creator-cam"
    if profile not in {"creator-cam", "narrative-vo"}:
        raise ValueError(f"--profile must be 'creator-cam' or 'narrative-vo', got {profile!r}")

    default_pause_ms = 900 if profile == "narrative-vo" else 350
    raw_max_pause = getattr(args, "max_pause_ms", None)
    max_pause_ms = default_pause_ms if raw_max_pause is None else int(raw_max_pause)

    no_auto_cut = bool(getattr(args, "no_auto_cut", False))
    effective_cut_silence = False if no_auto_cut else bool(args.cut_silence)
    effective_cut_fillers = False if no_auto_cut else bool(args.cut_fillers)

    if args.fps <= 0:
        raise ValueError(f"--fps must be positive, got {args.fps}")
    if max_pause_ms < 0 or args.pad_lead_ms < 0 or args.pad_tail_ms < 0 or args.crossfade_ms < 0:
        raise ValueError("Timing parameters (--max-pause-ms, --pad-*-ms, --crossfade-ms) must be >= 0.")
    if args.max_caption_words < 1:
        raise ValueError("--max-caption-words must be >= 1.")
    if not (0.0 <= args.denoise_mix <= 1.0):
        raise ValueError(f"--denoise-mix must be in [0.0, 1.0], got {args.denoise_mix}")
    if not (-36.0 <= args.target_lufs <= -5.0):
        raise ValueError(f"--target-lufs out of safe broadcast range (-36..-5): {args.target_lufs}")

    exclude_ranges_ms = parse_exclude_ranges(args.exclude_ranges)
    grade_filter = ""
    if profile != "narrative-vo":
        grade_overrides = load_grade_overrides(args.grade_json) or {}
        if args.hflip:
            grade_overrides["hflip"] = True
        if (args.grade_preset and args.grade_preset != "none") or grade_overrides:
            grade_spec = resolve_grade_spec(preset=args.grade_preset, overrides=grade_overrides or None)
            grade_filter = build_grade_filtergraph(grade_spec)

    repo_root = Path(__file__).resolve().parent.parent
    public_root = _detect_public_root(repo_root)

    raw_scratch = getattr(args, "scratch_tts", None)
    tts_prompt = args.tts_text if raw_scratch in {None, "__USE_TTS_TEXT__"} else raw_scratch
    if raw_scratch == "__USE_TTS_TEXT__" and not tts_prompt:
        raise ValueError("--scratch-tts used without text; provide --scratch-tts \"<text>\" or --tts-text \"<text>\".")

    with tempfile.TemporaryDirectory(prefix="motionstudio_ingest_") as tmp_str:
        work_dir = Path(tmp_str)
        requested_slug = getattr(args, "slug", None)

        if args.input is not None:
            input_path = args.input.resolve()
            slug = _slugify(requested_slug) if requested_slug else _slugify(input_path.stem)
        elif tts_prompt and (args.mode == "voiceover" or profile == "narrative-vo"):
            slug = _slugify(requested_slug) if requested_slug else _slugify(tts_prompt[:32])
            tts = get_tts_backend(args.tts_backend)
            tts_wav = work_dir / f"{slug}_tts.wav"
            tts.synthesize(tts_prompt, tts_wav, voice=args.tts_voice)
            input_path = tts_wav
        else:
            raise ValueError(
                "Provide --input <path_to_media> (or --tts-text / --scratch-tts with --mode voiceover or --profile narrative-vo)."
            )

        if args.out_dir is not None:
            out_dir = args.out_dir.resolve()
        elif public_root is not None:
            out_dir = public_root / "ingest" / slug
        else:
            out_dir = repo_root / "public" / "ingest" / slug

        out_dir.mkdir(parents=True, exist_ok=True)

        probe = probe_media(input_path)
        if not probe.has_audio:
            raise RuntimeError(f"Input media has no audio stream: {input_path}")

        include_video = probe.has_video and args.mode != "voiceover" and profile != "narrative-vo"
        effective_mode = "voiceover" if (args.mode == "voiceover" or profile == "narrative-vo") else "talking-head"

        raw_48k_wav = work_dir / "raw_48k.wav"
        clean_voice_wav = out_dir / "clean_voice.wav"
        clean_16k_wav = work_dir / "clean_16k.wav"
        master_voice_wav = out_dir / "master_voice.wav"
        master_video_mp4 = (out_dir / "master_video.mp4") if include_video else None
        cuts_json_path = out_dir / "cuts.json"
        telemetry_json_path = out_dir / "studio_telemetry.json"

        # 1. Extract 48kHz mono PCM speech & run denoise + EQ/comp/de-ess + two-pass -14 LUFS
        extract_mono_wav(input_path, raw_48k_wav, sample_rate=48000)
        master_stats = master_audio(
            raw_48k_wav,
            clean_voice_wav,
            denoise_mode=args.denoise,
            denoise_mix=args.denoise_mix,
            onnx_model=args.onnx_model,
            target_lufs=args.target_lufs,
            work_dir=work_dir,
        )

        # 2. Downsample cleaned audio to 16kHz for Silero VAD & faster-whisper word alignment
        downsample_wav(clean_voice_wav, clean_16k_wav, sample_rate=16000)
        vad_intervals = detect_speech_vad(clean_16k_wav, max_pause_ms=max_pause_ms)
        raw_words = transcribe_words(
            clean_16k_wav,
            model_name=args.whisper_model,
            max_pause_ms=max_pause_ms,
        )

        # 3. Build deterministic, frame-aligned Edit Decision List
        edl = build_edit_decision_list(
            total_duration_ms=probe.duration_ms,
            vad_intervals_ms=vad_intervals,
            raw_words=raw_words,
            has_video=include_video,
            fps=float(args.fps),
            cut_silence=effective_cut_silence,
            cut_fillers=effective_cut_fillers,
            max_pause_ms=max_pause_ms,
            pad_lead_ms=args.pad_lead_ms,
            pad_tail_ms=args.pad_tail_ms,
            crossfade_ms=args.crossfade_ms,
            exclude_ranges_ms=exclude_ranges_ms,
            vad_engine="silero-vad-onnx",
            asr_model=f"faster-whisper-{args.whisper_model}-int8",
        )

        # 4. Render smart-cut audio with triangular crossfades & verify post-cut loudness
        render_smart_cut_audio(clean_voice_wav, master_voice_wav, edl, work_dir=work_dir)
        post_lufs, true_peak_db = verify_and_trim_master_loudness(
            master_voice_wav,
            target_lufs=args.target_lufs,
        )
        master_stats = replace(
            master_stats,
            post_lufs=post_lufs,
            true_peak_db=true_peak_db,
        )

        # 5. Render CFR-locked H.264/AAC master_video.mp4 (when video present & talking-head mode)
        if include_video and master_video_mp4 is not None:
            render_smart_cut_video(
                probe,
                master_voice_wav,
                master_video_mp4,
                edl,
                fps=args.fps,
                work_dir=work_dir,
                grade_filter=grade_filter or None,
            )

        # 6. Remap timestamps, analyze RMS energy & emphasis peaks, and write telemetry
        cut_config: dict[str, Any] = {
            "mode": effective_mode,
            "denoise": args.denoise,
            "cutSilence": effective_cut_silence,
            "cutFillers": effective_cut_fillers,
            "maxPauseMs": max_pause_ms,
            "padLeadMs": args.pad_lead_ms,
            "padTailMs": args.pad_tail_ms,
            "crossfadeMs": args.crossfade_ms,
            "maxCaptionWords": args.max_caption_words,
            "targetLufs": args.target_lufs,
        }
        if exclude_ranges_ms:
            cut_config["excludeRanges"] = [list(r) for r in exclude_ranges_ms]
        if profile != "narrative-vo" and args.grade_preset and args.grade_preset != "none":
            cut_config["gradePreset"] = args.grade_preset

        telemetry = compile_telemetry(
            probe=probe,
            master_stats=master_stats,
            edl=edl,
            raw_words=raw_words,
            clean_voice_wav=clean_voice_wav,
            master_voice_wav=master_voice_wav,
            master_video_mp4=master_video_mp4,
            cuts_json_path=cuts_json_path,
            telemetry_json_path=telemetry_json_path,
            out_dir=out_dir,
            public_root=public_root,
            fps=args.fps,
            cut_config=cut_config,
            max_caption_words=args.max_caption_words,
            profile=profile,
        )

        if profile != "narrative-vo" and getattr(args, "extract_vision", False) and include_video and master_video_mp4 is not None:
            run_vision_pipeline(
                input_path=master_video_mp4,
                out_dir=out_dir,
                fps=args.fps,
                max_side=int(getattr(args, "vision_max_side", 720)),
                public_root=public_root,
            )

        return telemetry


def main(argv: Optional[list[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    telemetry = run_ingest(args)
    summary = {
        "schemaVersion": telemetry["schemaVersion"],
        "profile": telemetry["processingMeta"].get("profile", "creator-cam"),
        "inputFile": telemetry["source"]["inputFile"],
        "originalDurationMs": telemetry["source"]["originalDurationMs"],
        "cutDurationMs": telemetry["source"]["cutDurationMs"],
        "timeSavedMs": telemetry["source"]["timeSavedMs"],
        "postLufs": telemetry["processingMeta"]["postLufs"],
        "denoiseEngine": telemetry["processingMeta"]["denoiseEngine"],
        "wordCount": len(telemetry["words"]),
        "captionCount": len(telemetry["captions"]),
        "assets": telemetry["assets"],
    }
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
