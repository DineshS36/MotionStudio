"""Unit and end-to-end integration tests for MotionStudio Phase 1 pipeline."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
PIPELINE_DIR = REPO_ROOT / "pipeline"
ENGINE_DIR = REPO_ROOT / "motion-engine"

if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

from audio_dsp import (  # noqa: E402
    align_and_blend_wet_dry,
    apply_denoise,
    is_onnx_denoiser_ready,
    master_audio,
    measure_loudness,
    probe_duration_ms,
    read_pcm16_mono_wav,
    run_ffmpeg,
    run_ffprobe,
)
from color_grade import (  # noqa: E402
    _escape_ffmpeg_path,
    apply_color_grade,
    build_grade_filtergraph,
    build_parser as build_color_grade_parser,
    render_before_after_comparison,
    resolve_grade_spec,
)
from ingest import build_parser, run_ingest  # noqa: E402
from smart_cut import RawWord, build_edit_decision_list, parse_exclude_ranges  # noqa: E402
from telemetry import build_caption_chunks, remap_words_post_cut  # noqa: E402
from tts_adapter import WindowsSAPITTSAdapter  # noqa: E402
from vision import (  # noqa: E402
    build_parser as build_vision_parser,
    build_vision_telemetry_payload,
    compute_working_dimensions,
    encode_rgba_frames_to_vp9_alpha,
    nms_boxes,
    refine_alpha_and_despill_rgba,
    select_primary_face,
    smooth_and_upsample_face_tracks,
    verify_vp9_alpha,
)
from visual_qa import grab_frames, inspect_scopes  # noqa: E402


def _synthesize_speech_like_burst(
    duration_sec: float,
    *,
    sample_rate: int = 48000,
    amplitude: float = 0.28,
    f0_base: float = 150.0,
) -> np.ndarray:
    """Generate modulated harmonic formant burst that triggers neural VAD deterministically."""
    n = int(round(duration_sec * sample_rate))
    t = np.linspace(0.0, duration_sec, n, endpoint=False, dtype=np.float32)
    f0 = f0_base + 28.0 * np.sin(2.0 * np.pi * 2.5 * t)
    phase = 2.0 * np.pi * np.cumsum(f0) / float(sample_rate)
    glottal = np.sin(phase) + 0.6 * np.sin(2.0 * phase) + 0.35 * np.sin(3.0 * phase)
    formants = (
        0.5 * np.sin(2.0 * np.pi * 550.0 * t)
        + 0.35 * np.sin(2.0 * np.pi * 1500.0 * t)
        + 0.15 * np.sin(2.0 * np.pi * 2400.0 * t)
    )
    syllable_env = 0.5 * (1.0 - np.cos(2.0 * np.pi * 4.5 * t))
    fade = np.ones_like(t)
    ramp = min(int(0.02 * sample_rate), n // 4)
    if ramp > 0:
        fade[:ramp] = np.linspace(0.0, 1.0, ramp, dtype=np.float32)
        fade[-ramp:] = np.linspace(1.0, 0.0, ramp, dtype=np.float32)
    signal = amplitude * (0.5 * glottal + 0.5 * formants) * syllable_env * fade
    return np.clip(signal, -0.98, 0.98).astype(np.float32)


def _write_pcm16_wav(path: Path, samples: np.ndarray, sample_rate: int = 48000) -> Path:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype(np.int16)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())
    return path


def _run_node_ts_zod_script(
    files: list[str],
    eval_tail: str,
    arg_value: Path,
    compiled_dir: Path,
) -> dict:
    """Transpile TypeScript modules via repo compiler and evaluate a Zod check under NODE_PATH."""
    compiled_dir.mkdir(parents=True, exist_ok=True)
    files_json = json.dumps(files)
    node_script = (
        r"""
const fs = require("fs");
const path = require("path");
const ts = require(process.argv[1]);

const engineDir = process.argv[2];
const outDir = process.argv[3];
const inputFile = process.argv[4];
const files = """
        + files_json
        + r""";

for (const rel of files) {
  const srcPath = path.join(engineDir, rel);
  const srcText = fs.readFileSync(srcPath, "utf8");
  const transpiled = ts.transpileModule(srcText, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      strict: true,
    },
    fileName: srcPath,
  });
  const destPath = path.join(outDir, rel.replace(/\.ts$/, ".js"));
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, transpiled.outputText, "utf8");
}

module.paths.unshift(path.join(engineDir, "node_modules"));
"""
        + eval_tail
    )
    env = os.environ.copy()
    env["NODE_PATH"] = str(ENGINE_DIR / "node_modules")
    proc = subprocess.run(
        [
            "node",
            "-e",
            node_script,
            str(ENGINE_DIR / "node_modules" / "typescript"),
            str(ENGINE_DIR),
            str(compiled_dir),
            str(arg_value),
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        env=env,
        check=False,
    )
    assert proc.returncode == 0, (
        f"TypeScript Zod validation failed:\nSTDOUT: {proc.stdout}\nSTDERR: {proc.stderr}"
    )
    return json.loads(proc.stdout.strip())


def _validate_telemetry_with_ts_zod(telemetry_json: Path, tmp_dir: Path) -> dict:
    """Transpile motion-engine/src/pipeline/*.ts via repo TypeScript and run real Zod validateTelemetry."""
    eval_tail = r"""
const loader = require(path.join(outDir, "src/pipeline/index.js"));
const raw = JSON.parse(fs.readFileSync(inputFile, "utf8"));
const parsed = loader.validateTelemetry(raw);

const frame0Energy = loader.getEnergyAtFrame(parsed, 0);
const mappedFrame = loader.msToFrame(1000, parsed.source.fps);
const activeWord = parsed.words.length > 0 ? loader.getActiveWordAtFrame(parsed, parsed.words[0].startFrame) : null;
const activeCaption = parsed.captions.length > 0 ? loader.getActiveCaptionAtFrame(parsed, parsed.captions[0].startFrame) : null;

console.log(JSON.stringify({
  ok: true,
  schemaVersion: parsed.schemaVersion,
  frame0Energy,
  mappedFrame,
  activeWordId: activeWord ? activeWord.id : null,
  activeCaptionId: activeCaption ? activeCaption.id : null,
}));
"""
    return _run_node_ts_zod_script(
        [
            "src/studio/tokens.ts",
            "src/pipeline/telemetry.schema.ts",
            "src/pipeline/telemetry.loader.ts",
            "src/pipeline/index.ts",
        ],
        eval_tail,
        telemetry_json,
        tmp_dir / "_ts_compiled",
    )


def test_edl_filler_safety_and_crossfade_remapping() -> None:
    """Verify EDL cuts long silences & isolated fillers while protecting abutting real words."""
    raw_words = [
        RawWord("Hello", 400, 750, 0.96),
        RawWord("um", 1050, 1250, 0.90),        # Isolated: 300ms after Hello, 350ms before world -> CUT
        RawWord("world", 1600, 2000, 0.97),
        RawWord("um", 2040, 2180, 0.88),        # Unsafe: only 40ms after world -> KEEP
        RawWord("today.", 2210, 2600, 0.95),
        RawWord("Next", 4100, 4450, 0.96),      # After 1.5s pause -> separate segment
        RawWord("beat!", 4500, 4900, 0.97),
    ]
    edl = build_edit_decision_list(
        total_duration_ms=5200,
        vad_intervals_ms=[(380, 780), (1040, 1260), (1580, 2620), (4080, 4920)],
        raw_words=raw_words,
        has_video=False,
        fps=30.0,
        cut_silence=True,
        cut_fillers=True,
        max_pause_ms=350,
        pad_lead_ms=90,
        pad_tail_ms=110,
        crossfade_ms=15,
    )

    # Isolated filler index 1 ("um") removed; unsafe filler index 3 kept
    assert 1 in edl.removed_filler_word_indices
    assert 3 not in edl.removed_filler_word_indices
    assert any(not s.kept and s.reason == "filler" for s in edl.segments)
    assert any(not s.kept and s.reason == "silence" for s in edl.segments)
    assert edl.expected_cut_ms < 5200

    remapped = remap_words_post_cut(
        raw_words,
        edl,
        fps=30,
        cut_duration_ms=int(round(edl.expected_cut_ms)),
        emphasis_frames=[],
    )
    texts = [w.text for w in remapped]
    assert texts == ["Hello", "world", "um", "today.", "Next", "beat!"]
    for i in range(1, len(remapped)):
        assert remapped[i].start_ms >= remapped[i - 1].start_ms

    captions = build_caption_chunks(remapped, fps=30, max_caption_words=4, pause_break_ms=220)
    assert len(captions) == 3
    assert captions[0].text == "Hello"
    assert captions[1].text == "world um today."
    assert captions[2].text == "Next beat!"


def test_synthetic_wav_ingest_end_to_end(tmp_path: Path) -> None:
    """Run full pipeline on synthetic formant-burst WAV with 1.2s silences and verify all invariants."""
    sr = 48000
    silence_lead = np.zeros(int(0.6 * sr), dtype=np.float32)
    silence_gap = np.zeros(int(1.2 * sr), dtype=np.float32)
    burst_a = _synthesize_speech_like_burst(1.1, sample_rate=sr, amplitude=0.22, f0_base=145.0)
    burst_b = _synthesize_speech_like_burst(1.1, sample_rate=sr, amplitude=0.52, f0_base=175.0)
    burst_c = _synthesize_speech_like_burst(1.0, sample_rate=sr, amplitude=0.24, f0_base=155.0)

    raw_audio = np.concatenate([silence_lead, burst_a, silence_gap, burst_b, silence_gap, burst_c, silence_lead])
    raw_wav = _write_pcm16_wav(tmp_path / "synthetic_voice.wav", raw_audio, sample_rate=sr)
    out_dir = tmp_path / "out_wav"

    args = build_parser().parse_args(
        [
            "--input",
            str(raw_wav),
            "--out-dir",
            str(out_dir),
            "--fps",
            "30",
            "--mode",
            "voiceover",
            "--denoise",
            "auto",
            "--cut-silence",
            "true",
            "--cut-fillers",
            "true",
            "--whisper-model",
            "tiny.en",
            "--target-lufs",
            "-14",
        ]
    )
    telemetry = run_ingest(args)

    assert (out_dir / "clean_voice.wav").is_file()
    assert (out_dir / "master_voice.wav").is_file()
    assert not (out_dir / "master_video.mp4").exists()
    assert (out_dir / "cuts.json").is_file()
    assert (out_dir / "studio_telemetry.json").is_file()

    # Verify loudness within +-1.5 LU of -14 LUFS
    loud = measure_loudness(out_dir / "master_voice.wav", target_lufs=-14.0)
    measured_lufs = float(loud["input_i"])
    assert abs(measured_lufs - (-14.0)) <= 1.5, f"Expected ~-14 LUFS, got {measured_lufs}"
    assert abs(telemetry["processingMeta"]["postLufs"] - (-14.0)) <= 1.5

    # Verify 1.2s silences were cleanly cut
    assert telemetry["source"]["mediaType"] == "audio"
    assert telemetry["source"]["cutDurationMs"] < telemetry["source"]["originalDurationMs"] - 1000
    assert telemetry["assets"]["masterVideoPath"] is None

    # Verify FFprobe actual duration matches telemetry within <= 33ms
    actual_ms = probe_duration_ms(out_dir / "master_voice.wav")
    assert abs(telemetry["source"]["cutDurationMs"] - actual_ms) <= 33

    # Verify RMS energy envelope & emphasis detection
    env = telemetry["audioEnvelope"]
    assert env["frameCount"] == len(env["rmsPerFrame"])
    assert all(0.0 <= v <= 1.0 for v in env["rmsPerFrame"])
    assert len(env["emphasisFrames"]) >= 1

    # Verify real TypeScript Zod schema validation
    zod_res = _validate_telemetry_with_ts_zod(out_dir / "studio_telemetry.json", tmp_path)
    assert zod_res["ok"] is True
    assert zod_res["schemaVersion"] == "1.0.0"


def test_synthetic_mp4_ingest_end_to_end(tmp_path: Path) -> None:
    """Run full pipeline on synthetic 30fps MP4 with 1.2s silences and verify CFR + A/V sync."""
    sr = 48000
    silence_lead = np.zeros(int(0.5 * sr), dtype=np.float32)
    silence_gap = np.zeros(int(1.2 * sr), dtype=np.float32)
    burst_1 = _synthesize_speech_like_burst(1.0, sample_rate=sr, amplitude=0.25)
    burst_2 = _synthesize_speech_like_burst(1.1, sample_rate=sr, amplitude=0.35)
    audio = np.concatenate([silence_lead, burst_1, silence_gap, burst_2, silence_lead])

    wav_src = _write_pcm16_wav(tmp_path / "mp4_audio_src.wav", audio, sample_rate=sr)
    total_sec = audio.size / float(sr)
    mp4_src = tmp_path / "synthetic_talking_head.mp4"

    run_ffmpeg(
        [
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"testsrc2=size=640x360:rate=30:duration={total_sec:.3f}",
            "-i",
            str(wav_src),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-r",
            "30",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            "-shortest",
            str(mp4_src),
        ]
    )

    out_dir = tmp_path / "out_mp4"
    args = build_parser().parse_args(
        [
            "--input",
            str(mp4_src),
            "--out-dir",
            str(out_dir),
            "--fps",
            "30",
            "--mode",
            "talking-head",
            "--denoise",
            "auto",
            "--cut-silence",
            "true",
            "--cut-fillers",
            "true",
            "--whisper-model",
            "tiny.en",
            "--target-lufs",
            "-14",
        ]
    )
    telemetry = run_ingest(args)

    master_mp4 = out_dir / "master_video.mp4"
    master_wav = out_dir / "master_voice.wav"
    assert master_mp4.is_file()
    assert master_wav.is_file()
    assert telemetry["source"]["mediaType"] == "video"
    assert telemetry["source"]["width"] == 640
    assert telemetry["source"]["height"] == 360
    assert telemetry["source"]["cutDurationMs"] < telemetry["source"]["originalDurationMs"] - 800

    # Verify Constant Frame Rate 30/1
    probe_proc = run_ffprobe(
        [
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=r_frame_rate,avg_frame_rate",
            "-of",
            "json",
            str(master_mp4),
        ]
    )
    vstream = json.loads(probe_proc.stdout)["streams"][0]
    assert vstream["r_frame_rate"] == "30/1"
    assert vstream["avg_frame_rate"] == "30/1"

    # Verify A/V & telemetry duration match within <= 33ms
    wav_ms = probe_duration_ms(master_wav)
    mp4_ms = probe_duration_ms(master_mp4)
    assert abs(telemetry["source"]["cutDurationMs"] - wav_ms) <= 33
    assert abs(mp4_ms - wav_ms) <= 33

    # Verify loudness within +-1.5 LU of -14 LUFS
    loud = measure_loudness(master_wav, target_lufs=-14.0)
    assert abs(float(loud["input_i"]) - (-14.0)) <= 1.5

    # Verify TypeScript Zod validation
    zod_res = _validate_telemetry_with_ts_zod(out_dir / "studio_telemetry.json", tmp_path)
    assert zod_res["ok"] is True


def test_passthrough_no_cuts_preserves_duration(tmp_path: Path) -> None:
    """Verify --cut-silence false --cut-fillers false keeps full mastered timing intact."""
    sr = 48000
    audio = np.concatenate(
        [
            np.zeros(int(0.6 * sr), dtype=np.float32),
            _synthesize_speech_like_burst(0.9, sample_rate=sr),
            np.zeros(int(1.2 * sr), dtype=np.float32),
            _synthesize_speech_like_burst(0.9, sample_rate=sr),
        ]
    )
    wav_src = _write_pcm16_wav(tmp_path / "passthrough.wav", audio, sample_rate=sr)
    out_dir = tmp_path / "out_passthrough"

    args = build_parser().parse_args(
        [
            "--input",
            str(wav_src),
            "--out-dir",
            str(out_dir),
            "--mode",
            "voiceover",
            "--denoise",
            "off",
            "--cut-silence",
            "false",
            "--cut-fillers",
            "false",
            "--whisper-model",
            "tiny.en",
        ]
    )
    telemetry = run_ingest(args)
    assert telemetry["processingMeta"]["denoiseEngine"] == "off"
    assert abs(telemetry["source"]["cutDurationMs"] - telemetry["source"]["originalDurationMs"]) <= 33
    assert len(telemetry["cuts"]) == 1
    assert telemetry["cuts"][0]["kept"] is True


def test_spoken_speech_whisper_words_and_captions(tmp_path: Path) -> None:
    """Verify end-to-end Whisper word extraction, post-cut remapping, and caption chunking on spoken voice."""
    tts = WindowsSAPITTSAdapter()
    if not tts.is_available():
        pytest.skip("Windows SAPI TTS not available")

    part1 = tmp_path / "part1.wav"
    part2 = tmp_path / "part2.wav"
    tts.synthesize("Motion studio builds crisp videos.", part1)
    tts.synthesize("Every frame stays locked.", part2)

    sr = 48000
    def _load_f32(p: Path) -> np.ndarray:
        with wave.open(str(p), "rb") as wf:
            raw = wf.readframes(wf.getnframes())
        return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0

    combined = np.concatenate(
        [
            np.zeros(int(0.4 * sr), dtype=np.float32),
            _load_f32(part1),
            np.zeros(int(1.2 * sr), dtype=np.float32),
            _load_f32(part2),
            np.zeros(int(0.4 * sr), dtype=np.float32),
        ]
    )
    spoken_wav = _write_pcm16_wav(tmp_path / "spoken_combined.wav", combined, sample_rate=sr)
    out_dir = tmp_path / "out_spoken"

    args = build_parser().parse_args(
        [
            "--input",
            str(spoken_wav),
            "--out-dir",
            str(out_dir),
            "--fps",
            "30",
            "--mode",
            "voiceover",
            "--whisper-model",
            "tiny.en",
        ]
    )
    telemetry = run_ingest(args)

    assert telemetry["source"]["cutDurationMs"] < telemetry["source"]["originalDurationMs"] - 800
    assert len(telemetry["words"]) >= 6
    assert len(telemetry["captions"]) >= 2
    for w in telemetry["words"]:
        assert 0 <= w["startMs"] <= w["endMs"] <= telemetry["source"]["cutDurationMs"]
        assert 0 <= w["startFrame"] <= w["endFrame"] <= telemetry["audioEnvelope"]["frameCount"]

    zod_res = _validate_telemetry_with_ts_zod(out_dir / "studio_telemetry.json", tmp_path)
    assert zod_res["ok"] is True
    assert zod_res["activeWordId"] == 0
    assert zod_res["activeCaptionId"] == 0


def _rms_db(samples: np.ndarray) -> float:
    rms = float(np.sqrt(np.mean(np.square(samples.astype(np.float64)))))
    return 20.0 * float(np.log10(max(rms, 1e-9)))


def test_wet_dry_alignment_and_noise_floor_attenuation(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify wet/dry exact sample alignment, missing-model fallback, and pause noise-floor SNR improvement."""
    sr = 48000
    rng = np.random.default_rng(42)

    # 1. Exact sample-length alignment & clamping on shorter/longer/equal wet arrays
    dry_vec = np.linspace(-0.5, 0.5, 1000, dtype=np.float32)
    wet_short = np.full(880, 0.25, dtype=np.float32)
    wet_long = np.full(1250, 2.5, dtype=np.float32)

    out_short = align_and_blend_wet_dry(dry_vec, wet_short, denoise_mix=0.88)
    out_long = align_and_blend_wet_dry(dry_vec, wet_long, denoise_mix=0.88)
    out_dry_only = align_and_blend_wet_dry(dry_vec, wet_short, denoise_mix=0.0)

    assert out_short.shape == dry_vec.shape
    assert out_long.shape == dry_vec.shape
    assert float(np.max(np.abs(out_long))) <= 1.0
    assert np.allclose(out_dry_only, dry_vec, atol=1e-6)

    # 2. Construct deterministic synthetic speech burst + steady broadband fan noise (-44 dBFS)
    pause_a = rng.normal(0.0, 0.006, int(0.8 * sr)).astype(np.float32)
    pause_b = rng.normal(0.0, 0.006, int(0.8 * sr)).astype(np.float32)
    speech_mid = _synthesize_speech_like_burst(1.0, sample_rate=sr, amplitude=0.22)
    noise_mid = rng.normal(0.0, 0.006, speech_mid.size).astype(np.float32)
    noisy_clip = np.concatenate([pause_a, np.clip(speech_mid + noise_mid, -0.98, 0.98), pause_b])
    noisy_wav = _write_pcm16_wav(tmp_path / "noisy_speech.wav", noisy_clip, sample_rate=sr)

    raw_samples, raw_sr = read_pcm16_mono_wav(noisy_wav)
    assert raw_sr == sr
    pause_slice = slice(int(0.15 * sr), int(0.65 * sr))
    speech_slice = slice(int(0.95 * sr), int(1.65 * sr))
    raw_snr_db = _rms_db(raw_samples[speech_slice]) - _rms_db(raw_samples[pause_slice])

    # 3. Missing ONNX weights: auto falls back cleanly offline; explicit onnx raises clear error
    missing_model = tmp_path / "nonexistent_dpdfnet2_48khz_hr.onnx"
    fallback_wav = tmp_path / "fallback_denoised.wav"
    assert apply_denoise(noisy_wav, fallback_wav, mode="auto", onnx_model=str(missing_model)) == "ffmpeg-afftdn"
    fb_samples, _ = read_pcm16_mono_wav(fallback_wav)
    assert fb_samples.size == raw_samples.size

    with pytest.raises(RuntimeError, match="download_models.py"):
        apply_denoise(noisy_wav, tmp_path / "should_fail.wav", mode="onnx", onnx_model=str(missing_model))

    # 4. Verify FFmpeg anti-pump agate + mastering chain preserves sample duration and improves pause SNR
    ffmpeg_mastered = tmp_path / "mastered_ffmpeg.wav"
    stats_ff = master_audio(noisy_wav, ffmpeg_mastered, denoise_mode="ffmpeg", work_dir=tmp_path / "w_ff")
    assert stats_ff.denoise_engine == "ffmpeg-afftdn"
    ff_samples, _ = read_pcm16_mono_wav(ffmpeg_mastered)
    assert abs(ff_samples.size - raw_samples.size) <= int(sr / 30)
    ff_snr_db = _rms_db(ff_samples[speech_slice]) - _rms_db(ff_samples[pause_slice])
    assert ff_snr_db > raw_snr_db + 6.0, f"Expected >=6 dB pause SNR gain, got raw={raw_snr_db:.2f}, ff={ff_snr_db:.2f}"

    # 5. Offline sherpa-onnx API wiring + wet/dry alignment test (always runs offline via stub)
    import types

    dummy_onnx = tmp_path / "dpdfnet2_48khz_hr.onnx"
    dummy_onnx.write_bytes(b"stub-onnx")

    class _StubDpdfNetCfg:
        def __init__(self, model: str = "", attenuation_limit_db: float = 0.0) -> None:
            self.model = model
            self.attenuation_limit_db = attenuation_limit_db

    class _StubGtcrnCfg:
        def __init__(self, model: str = "") -> None:
            self.model = model

    class _StubModelCfg:
        def __init__(self, dpdfnet=None, gtcrn=None, num_threads: int = 1, debug: bool = False, provider: str = "cpu") -> None:
            self.dpdfnet = dpdfnet
            self.gtcrn = gtcrn
            self.num_threads = num_threads
            self.debug = debug
            self.provider = provider

    class _StubCfg:
        def __init__(self, model) -> None:
            self.model = model

        def validate(self) -> bool:
            return Path(self.model.dpdfnet.model).is_file()

    class _StubDenoised:
        def __init__(self, samples: np.ndarray, sample_rate: int) -> None:
            self.samples = samples
            self.sample_rate = sample_rate

    class _StubDenoiser:
        def __init__(self, cfg) -> None:
            self.cfg = cfg
            self.sample_rate = 48000

        def run(self, samples: np.ndarray, sample_rate: int) -> _StubDenoised:
            assert sample_rate == 48000
            # Simulate neural fan-noise suppression while preserving speech burst (trimmed by 64 samples to test alignment)
            clean_est = np.concatenate(
                [
                    np.zeros(int(0.8 * sr), dtype=np.float32),
                    speech_mid,
                    np.zeros(int(0.8 * sr), dtype=np.float32),
                ]
            )[:-64]
            return _StubDenoised(clean_est, 48000)

    stub_mod = types.ModuleType("sherpa_onnx")
    stub_mod.OfflineSpeechDenoiserDpdfNetModelConfig = _StubDpdfNetCfg
    stub_mod.OfflineSpeechDenoiserGtcrnModelConfig = _StubGtcrnCfg
    stub_mod.OfflineSpeechDenoiserModelConfig = _StubModelCfg
    stub_mod.OfflineSpeechDenoiserConfig = _StubCfg
    stub_mod.OfflineSpeechDenoiser = _StubDenoiser
    with monkeypatch.context() as mp:
        mp.setitem(sys.modules, "sherpa_onnx", stub_mod)
        out_stub = tmp_path / "denoised_stub.wav"
        engine = apply_denoise(
            noisy_wav,
            out_stub,
            mode="onnx",
            denoise_mix=0.88,
            onnx_model=str(dummy_onnx),
        )
        assert engine == "sherpa-onnx-dpdfnet2-48k"
        stub_samples, _ = read_pcm16_mono_wav(out_stub)
        assert stub_samples.size == raw_samples.size
        stub_snr_db = _rms_db(stub_samples[speech_slice]) - _rms_db(stub_samples[pause_slice])
        assert stub_snr_db > raw_snr_db + 12.0

    # 6. If real ONNX weights are cached locally, also verify live DPDFNet2 inference end-to-end
    if is_onnx_denoiser_ready("dpdfnet2-48k"):
        onnx_mastered = tmp_path / "mastered_onnx_real.wav"
        stats_onnx = master_audio(
            noisy_wav,
            onnx_mastered,
            denoise_mode="onnx",
            denoise_mix=0.88,
            onnx_model="dpdfnet2-48k",
            work_dir=tmp_path / "w_onnx",
        )
        assert stats_onnx.denoise_engine == "sherpa-onnx-dpdfnet2-48k"
        onnx_samples, _ = read_pcm16_mono_wav(onnx_mastered)
        assert abs(onnx_samples.size - raw_samples.size) <= int(sr / 30)
        onnx_snr_db = _rms_db(onnx_samples[speech_slice]) - _rms_db(onnx_samples[pause_slice])
        assert onnx_snr_db > raw_snr_db + 10.0, f"Expected >=10 dB ONNX pause SNR gain, got {onnx_snr_db:.2f}"


def test_color_grade_and_scopes(tmp_path: Path) -> None:
    """Verify deterministic color grading presets, LUT path escaping, Rec.709 scopes, and JPEG frame grabs."""
    # 1. Identity spec compiles to empty no-op; missing LUT raises clear error; Windows ':' escaped
    assert build_grade_filtergraph(resolve_grade_spec()) == ""
    with pytest.raises(FileNotFoundError):
        resolve_grade_spec(overrides={"lut_path": str(tmp_path / "missing.cube")})
    assert "\\:" in _escape_ffmpeg_path(r"C:\MotionStudio\look.cube")

    # 2. Generate synthetic yellow-cast 30fps MP4
    yellow_mp4 = tmp_path / "yellow_cast.mp4"
    run_ffmpeg(
        [
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=0xD8C66A:size=480x360:rate=30:duration=2.0",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(yellow_mp4),
        ]
    )

    before = inspect_scopes(yellow_mp4, num_samples=3)
    assert "WARM_CAST" in before["warnings"]
    assert "FLAT_CONTRAST (dynamic_range < 0.55)" in before["warnings"]
    assert "WASHED_BLACKS (luma_p05 > 0.12)" in before["warnings"]
    for key in (
        "luma_p05",
        "luma_p95",
        "dynamic_range",
        "center_luma_mean",
        "border_luma_mean",
        "subject_bg_delta",
        "neutral_pixel_pct",
        "neutral_rgb_cast",
    ):
        assert key in before
    before_rb_gap = before["rgb_mean"]["r"] - before["rgb_mean"]["b"]
    assert before_rb_gap > 0.3

    # 3. Verify GradeSpec spatial filters (hqdn3d, unsharp, vignette, hflip, pl=1) & cyber-studio preset
    spatial_fg = build_grade_filtergraph(
        resolve_grade_spec(
            overrides={
                "denoise_strength": 0.35,
                "sharpen": 0.4,
                "vignette": 0.3,
                "hflip": True,
                "shadows": [-0.04, 0.0, 0.05],
            }
        )
    )
    assert "hflip" in spatial_fg
    assert "hqdn3d=1.20:1.20:3.00:3.00" in spatial_fg
    assert ":pl=1" in spatial_fg
    assert "unsharp=5:5:" in spatial_fg and ":5:5:0.0" in spatial_fg
    assert "vignette=angle=" in spatial_fg

    spec = resolve_grade_spec(preset="cyber-studio", overrides={"hflip": True})
    assert build_grade_filtergraph(spec) != ""
    graded_mp4 = tmp_path / "graded_cyber.mp4"
    apply_color_grade(yellow_mp4, graded_mp4, spec, fps=30)
    assert graded_mp4.is_file()

    after = inspect_scopes(graded_mp4, num_samples=3)
    after_rb_gap = after["rgb_mean"]["r"] - after["rgb_mean"]["b"]
    assert after_rb_gap < before_rb_gap, f"Expected reduced warm R-B gap: before={before_rb_gap}, after={after_rb_gap}"
    assert after["center_luma_mean"] > after["border_luma_mean"]
    assert after["subject_bg_delta"] > 0.0

    # 4. Verify single, contact_sheet, and before/after comparison JPEGs
    single_jpg = tmp_path / "single.jpg"
    sheet_jpg = tmp_path / "sheet.jpg"
    cmp_jpg = tmp_path / "compare.jpg"
    grab_frames(graded_mp4, single_jpg, mode="single", time_s=0.5)
    grab_frames(graded_mp4, sheet_jpg, mode="contact_sheet", cols=2, rows=2, tile_width=240)
    render_before_after_comparison(yellow_mp4, cmp_jpg, spec, time_s=0.5, panel_width=240)

    for jpg in (single_jpg, sheet_jpg, cmp_jpg):
        data = jpg.read_bytes()
        assert jpg.is_file() and len(data) > 200
        assert data[:3] == b"\xff\xd8\xff"


def test_obsidian_studio_preset(tmp_path: Path) -> None:
    """Verify obsidian-studio mint-wall compensation preset compiles valid FFmpeg filters and runs cleanly."""
    spec = resolve_grade_spec(preset="obsidian-studio")
    fg = build_grade_filtergraph(spec)
    assert "hqdn3d=" in fg
    assert "colorbalance=" in fg and "gm=-0.0350" in fg and ":pl=1" in fg
    assert "unsharp=5:5:0.420:5:5:0.0" in fg
    assert "curves=master=" in fg
    assert spec["hflip"] is False

    # Verify CLI parsers accept obsidian-studio
    cg_args = build_color_grade_parser().parse_args(
        ["--slug", "demo-slug", "--preset", "obsidian-studio"]
    )
    assert cg_args.preset == "obsidian-studio"
    ing_args = build_parser().parse_args(
        ["--input", "mock.mp4", "--out-dir", str(tmp_path), "--grade-preset", "obsidian-studio"]
    )
    assert ing_args.grade_preset == "obsidian-studio"

    # Synthetic indoor mint-tinted wall clip
    mint_mp4 = tmp_path / "mint_wall.mp4"
    run_ffmpeg(
        [
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=0x80B09A:size=480x360:rate=30:duration=1.5",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(mint_mp4),
        ]
    )
    before = inspect_scopes(mint_mp4, num_samples=3)
    before_green_excess = before["rgb_mean"]["g"] - 0.5 * (
        before["rgb_mean"]["r"] + before["rgb_mean"]["b"]
    )

    graded_mp4 = tmp_path / "graded_obsidian.mp4"
    apply_color_grade(mint_mp4, graded_mp4, spec, fps=30)
    assert graded_mp4.is_file() and graded_mp4.stat().st_size > 1000

    after = inspect_scopes(graded_mp4, num_samples=3)
    after_green_excess = after["rgb_mean"]["g"] - 0.5 * (
        after["rgb_mean"]["r"] + after["rgb_mean"]["b"]
    )
    assert after_green_excess < before_green_excess, (
        f"Expected reduced mint green excess: before={before_green_excess:.4f}, after={after_green_excess:.4f}"
    )
    assert after["shadow_clip_pct"] <= 5.0
    assert after["highlight_clip_pct"] <= 2.0


def test_exclude_ranges_take_trimming(tmp_path: Path) -> None:
    """Verify --exclude-ranges removes specified span even with cut-silence/cut-fillers false and keeps A/V locked."""
    assert parse_exclude_ranges("1200-2400, 2200-2600") == [(1200, 2600)]

    sr = 48000
    audio = np.concatenate(
        [
            _synthesize_speech_like_burst(1.2, sample_rate=sr, amplitude=0.25),
            _synthesize_speech_like_burst(1.2, sample_rate=sr, amplitude=0.28),
            _synthesize_speech_like_burst(1.6, sample_rate=sr, amplitude=0.25),
        ]
    )
    total_sec = audio.size / float(sr)
    wav_src = _write_pcm16_wav(tmp_path / "exclude_src.wav", audio, sample_rate=sr)
    mp4_src = tmp_path / "exclude_src.mp4"
    run_ffmpeg(
        [
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"testsrc2=size=480x360:rate=30:duration={total_sec:.3f}",
            "-i",
            str(wav_src),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-r",
            "30",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            "-shortest",
            str(mp4_src),
        ]
    )

    out_dir = tmp_path / "out_exclude"
    args = build_parser().parse_args(
        [
            "--input",
            str(mp4_src),
            "--out-dir",
            str(out_dir),
            "--fps",
            "30",
            "--mode",
            "talking-head",
            "--denoise",
            "off",
            "--cut-silence",
            "false",
            "--cut-fillers",
            "false",
            "--exclude-ranges",
            "1200-2400",
            "--grade-preset",
            "clean-neutral",
            "--whisper-model",
            "tiny.en",
        ]
    )
    telemetry = run_ingest(args)

    wav_ms = probe_duration_ms(out_dir / "master_voice.wav")
    vid_ms = probe_duration_ms(out_dir / "master_video.mp4")
    assert abs(vid_ms - wav_ms) <= 33
    assert telemetry["source"]["cutDurationMs"] < telemetry["source"]["originalDurationMs"] - 900

    cuts_data = json.loads((out_dir / "cuts.json").read_text(encoding="utf-8"))
    excluded_entries = [c for c in cuts_data if c.get("kind") == "excluded"]
    assert len(excluded_entries) == 1
    assert excluded_entries[0]["kept"] is False
    assert excluded_entries[0]["reason"] == "excluded"

    zod_res = _validate_telemetry_with_ts_zod(out_dir / "studio_telemetry.json", tmp_path)
    assert zod_res["ok"] is True


def _validate_vision_telemetry_with_ts_zod(vision_json: Path, tmp_dir: Path) -> dict:
    """Transpile sceneManifest.schema.ts via repo TypeScript and run real VisionTelemetrySchema.parse."""
    eval_tail = r"""
const schemaMod = require(path.join(outDir, "src/v2/schema/sceneManifest.schema.js"));
const raw = JSON.parse(fs.readFileSync(inputFile, "utf8"));
const parsed = schemaMod.VisionTelemetrySchema.parse(raw);

console.log(JSON.stringify({
  ok: true,
  schemaVersion: parsed.schemaVersion,
  fps: parsed.fps,
  foregroundAlphaVideoPath: parsed.foregroundAlphaVideoPath,
  frameCount: parsed.frames.length,
}));
"""
    return _run_node_ts_zod_script(
        [
            "src/studio/tokens.ts",
            "src/v2/schema/sceneManifest.schema.ts",
        ],
        eval_tail,
        vision_json,
        tmp_dir / "_ts_compiled_vision",
    )


def test_vision_face_smoothing_and_alpha_vp9_pipeline(tmp_path: Path) -> None:
    """Offline Phase 3 test: face smoothing/hold-on-miss, VP9 yuva420p alpha survival, and Zod validation."""
    # 1. Working resolution helper
    assert compute_working_dimensions(480, 854, max_side=720) == (404, 720)
    assert compute_working_dimensions(480, 720, max_side=720) == (480, 720)
    assert compute_working_dimensions(1080, 1920, max_side=720) == (404, 720)

    # 2. Pure-NumPy NMS + center-weighted primary face selection
    boxes = np.array(
        [
            [0.05, 0.05, 0.15, 0.15],  # Small off-center background box
            [0.32, 0.22, 0.68, 0.58],  # Primary centered speaker face
            [0.33, 0.23, 0.67, 0.57],  # Duplicate overlapping box (should be suppressed by NMS)
        ],
        dtype=np.float32,
    )
    scores = np.array([0.92, 0.88, 0.85], dtype=np.float32)
    kept = nms_boxes(boxes, scores, iou_threshold=0.30)
    assert kept == [0, 1]
    primary = select_primary_face(boxes, scores, score_threshold=0.70, iou_threshold=0.30)
    assert primary is not None
    assert abs(primary["x"] - 0.32) < 1e-4

    # 3. Deadzone + EMA smoothing + hold-on-miss + 30fps upsampling (no null jumps on dropout)
    raw_10hz = [
        {"x": 0.30, "y": 0.20, "width": 0.35, "height": 0.30},
        {"x": 0.304, "y": 0.202, "width": 0.35, "height": 0.30},  # < 0.008 deadzone -> exact hold
        None,  # dropped detection -> hold last valid smoothed bbox
        None,  # dropped detection -> hold last valid smoothed bbox
        {"x": 0.38, "y": 0.24, "width": 0.35, "height": 0.30},  # smooth step via EMA 0.25
    ]
    upsampled = smooth_and_upsample_face_tracks(
        raw_10hz,
        total_frames=15,
        sample_fps=10.0,
        target_fps=30.0,
        ema_alpha=0.25,
        deadzone=0.008,
    )
    assert len(upsampled) == 15
    assert all(item is not None for item in upsampled)
    assert upsampled[3] == upsampled[0]
    assert upsampled[9] == upsampled[0]
    assert 0.315 <= upsampled[14]["x"] <= 0.325  # type: ignore[index]

    fallback = {"x": 0.28, "y": 0.14, "width": 0.42, "height": 0.26}
    fb_frames = smooth_and_upsample_face_tracks(
        [None, None, None],
        total_frames=9,
        fallback_bbox=fallback,
    )
    assert len(fb_frames) == 9
    assert fb_frames[4] == fallback

    # 4. Matte 1px choke, tight <0.12 alpha cutoff, and warm boundary despill
    test_h, test_w = 16, 16
    src_f = np.zeros((test_h, test_w, 3), dtype=np.float32)
    fgr_f = np.zeros((test_h, test_w, 3), dtype=np.float32)
    pha_f = np.zeros((test_h, test_w), dtype=np.float32)
    # Faint wall haze (0.10) should choke & clamp cleanly to 0 transparent
    pha_f[1, 1] = 0.10
    # Semi-transparent hair edge (0.45) surrounded by 0 background with warm pink wall spill
    pha_f[4:12, 4:12] = 0.98
    pha_f[3, 5:11] = 0.45
    src_f[4:12, 4:12] = [0.65, 0.45, 0.35]  # Untouched interior skin tone
    fgr_f[4:12, 4:12] = [0.65, 0.45, 0.35]
    src_f[3, 5:11] = [0.95, 0.40, 0.45]     # Pinkish wall spill on outer hair fringe
    fgr_f[3, 5:11] = [0.95, 0.40, 0.45]

    refined_rgba, refined_pha = refine_alpha_and_despill_rgba(src_f, fgr_f, pha_f)
    assert refined_rgba.dtype == np.uint8 and refined_rgba.shape == (test_h, test_w, 4)
    assert refined_pha[1, 1] == 0.0 and refined_rgba[1, 1, 3] == 0
    # 1px outer border next to 0 bg eroded gently and boundary chroma spread shrunk >= 40%
    assert 0.0 < refined_pha[3, 6] < 0.35
    orig_chroma = float(fgr_f[3, 6, 0] - fgr_f[3, 6, 1])
    new_chroma = (int(refined_rgba[3, 6, 0]) - int(refined_rgba[3, 6, 1])) / 255.0
    assert new_chroma < orig_chroma * 0.55
    # Interior core pixel (6,6) preserved true color & full opacity
    assert refined_rgba[6, 6, 3] == 255
    assert abs(int(refined_rgba[6, 6, 0]) - round(0.65 * 255)) <= 1

    # 5. Encode synthetic RGBA frames to VP9 yuva420p and verify alpha via -c:v libvpx-vp9 -i
    w, h, n_frames, fps = 160, 240, 15, 30
    rgba_list: list[np.ndarray] = []
    for _ in range(n_frames):
        frame = np.zeros((h, w, 4), dtype=np.uint8)
        frame[40:200, 40:120, 0] = 0
        frame[40:200, 40:120, 1] = 240
        frame[40:200, 40:120, 2] = 255
        frame[40:200, 40:120, 3] = 255
        frame[38:40, 40:120, 3] = 128
        rgba_list.append(frame)

    alpha_webm = tmp_path / "fg_alpha.webm"
    encoded_count = encode_rgba_frames_to_vp9_alpha(iter(rgba_list), alpha_webm, width=w, height=h, fps=fps)
    assert encoded_count == n_frames
    assert alpha_webm.is_file() and alpha_webm.stat().st_size > 500

    verif = verify_vp9_alpha(alpha_webm)
    assert verif.passed is True
    assert verif.width == w and verif.height == h
    assert verif.transparent_pct > 25.0
    assert verif.opaque_pct > 25.0

    # Negative check: completely opaque RGB/RGBA encode must fail alpha verification
    opaque_frames = [np.full((h, w, 4), 255, dtype=np.uint8) for _ in range(6)]
    opaque_webm = tmp_path / "opaque.webm"
    encode_rgba_frames_to_vp9_alpha(iter(opaque_frames), opaque_webm, width=w, height=h, fps=fps)
    with pytest.raises(RuntimeError, match="alpha check failed"):
        verify_vp9_alpha(opaque_webm)

    # 5. Validate vision_telemetry.json against TypeScript Zod VisionTelemetrySchema
    vision_json = tmp_path / "vision_telemetry.json"
    payload = build_vision_telemetry_payload(
        fps=fps,
        fg_alpha_ref="ingest/synth-test/fg_alpha.webm",
        face_frames=upsampled,
    )
    vision_json.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    zod_vision = _validate_vision_telemetry_with_ts_zod(vision_json, tmp_path)
    assert zod_vision["ok"] is True
    assert zod_vision["schemaVersion"] == "1.0.0"
    assert zod_vision["foregroundAlphaVideoPath"] == "ingest/synth-test/fg_alpha.webm"
    assert zod_vision["frameCount"] == n_frames


def test_narrative_vo_profile_preserves_pauses_skips_vision_and_emits_word_ids(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Verify --profile narrative-vo keeps 900ms pauses, skips vision/grading, supports --scratch-tts, and passes Zod."""
    sr = 48000
    # 1. Synthetic MP4 with a 650ms internal silence gap:
    #    - creator-cam (350ms) would cut it; narrative-vo (900ms default) preserves it intact.
    #    - narrative-vo also skips video render, color grade, and vision.py even if requested.
    burst_1 = _synthesize_speech_like_burst(0.9, sample_rate=sr, amplitude=0.25)
    pause_650ms = np.zeros(int(0.65 * sr), dtype=np.float32)
    burst_2 = _synthesize_speech_like_burst(0.9, sample_rate=sr, amplitude=0.30)
    vo_audio = np.concatenate([burst_1, pause_650ms, burst_2])
    vo_wav = _write_pcm16_wav(tmp_path / "narrative_src.wav", vo_audio, sample_rate=sr)
    vo_mp4 = tmp_path / "narrative_with_video.mp4"
    run_ffmpeg(
        [
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"testsrc2=size=320x240:rate=30:duration={vo_audio.size / float(sr):.3f}",
            "-i",
            str(vo_wav),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-r",
            "30",
            "-c:a",
            "aac",
            "-shortest",
            str(vo_mp4),
        ]
    )

    out_vo = tmp_path / "out_narrative_vo"
    args_vo = build_parser().parse_args(
        [
            "--input",
            str(vo_mp4),
            "--out-dir",
            str(out_vo),
            "--profile",
            "narrative-vo",
            "--denoise",
            "off",
            "--grade-preset",
            "cyber-studio",
            "--extract-vision",
            "true",
            "--whisper-model",
            "tiny.en",
        ]
    )
    tel_vo = run_ingest(args_vo)
    assert tel_vo["processingMeta"]["profile"] == "narrative-vo"
    assert tel_vo["processingMeta"]["cutConfig"]["maxPauseMs"] == 900
    assert tel_vo["assets"]["masterVideoPath"] is None
    assert not (out_vo / "master_video.mp4").exists()
    assert not (out_vo / "fg_alpha.webm").exists()
    assert not (out_vo / "vision_telemetry.json").exists()
    # 650ms internal pause was preserved (cut duration stays within ~250ms of original)
    assert tel_vo["source"]["cutDurationMs"] >= tel_vo["source"]["originalDurationMs"] - 350

    zod_vo = _validate_telemetry_with_ts_zod(out_vo / "studio_telemetry.json", tmp_path)
    assert zod_vo["ok"] is True

    # 2. Offline --scratch-tts + --no-auto-cut + deterministic wordId ("w_0001") + resolveWordTriggerFrame
    tts = WindowsSAPITTSAdapter()
    if tts.is_available():
        part_a = tmp_path / "tts_a.wav"
        part_b = tmp_path / "tts_b.wav"
        tts.synthesize("First chapter builds clarity.", part_a)
        tts.synthesize("Second chapter builds motion.", part_b)

        def _load_f32(p: Path) -> np.ndarray:
            with wave.open(str(p), "rb") as wf:
                raw = wf.readframes(wf.getnframes())
            return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0

        spoken = np.concatenate(
            [
                _load_f32(part_a),
                np.zeros(int(0.8 * sr), dtype=np.float32),
                _load_f32(part_b),
            ]
        )
        scratch_wav = _write_pcm16_wav(tmp_path / "scratch_spoken.wav", spoken, sample_rate=sr)

        class _OfflineScratchTTS:
            name = "offline-stub-tts"

            def synthesize(self, text: str, out_wav: Path, *, voice=None) -> None:
                import shutil

                out_wav.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(scratch_wav, out_wav)

        import ingest as ingest_mod

        with monkeypatch.context() as mp:
            mp.setattr(ingest_mod, "get_tts_backend", lambda _name="auto": _OfflineScratchTTS())
            out_tts = tmp_path / "out_scratch_tts"
            args_tts = build_parser().parse_args(
                [
                    "--out-dir",
                    str(out_tts),
                    "--profile",
                    "narrative-vo",
                    "--scratch-tts",
                    "First chapter builds clarity. Second chapter builds motion.",
                    "--no-auto-cut",
                    "--denoise",
                    "off",
                    "--whisper-model",
                    "tiny.en",
                ]
            )
            tel_tts = run_ingest(args_tts)

        assert tel_tts["processingMeta"]["profile"] == "narrative-vo"
        assert tel_tts["processingMeta"]["cutConfig"]["cutSilence"] is False
        assert tel_tts["processingMeta"]["cutConfig"]["cutFillers"] is False
        assert abs(tel_tts["source"]["cutDurationMs"] - tel_tts["source"]["originalDurationMs"]) <= 33
        assert len(tel_tts["words"]) >= 4
        for idx, word in enumerate(tel_tts["words"]):
            assert word["id"] == idx
            assert word["wordId"] == f"w_{idx + 1:04d}"

        # Validate resolveWordTriggerFrame via live transpiled TypeScript loader
        trigger_tail = r"""
const loader = require(path.join(outDir, "src/pipeline/index.js"));
const raw = JSON.parse(fs.readFileSync(inputFile, "utf8"));
const parsed = loader.validateTelemetry(raw);
const byWordId = loader.resolveWordTriggerFrame(parsed, { wordId: "w_0002", offsetMs: 100 });
const byToken = loader.resolveWordTriggerFrame(parsed, {
  token: parsed.words[1].text,
  occurrence: 1,
  windowStartFrame: 0,
  windowEndFrame: parsed.audioEnvelope.frameCount,
  offsetMs: 0,
});
console.log(JSON.stringify({
  ok: true,
  profile: parsed.processingMeta.profile,
  firstWordId: parsed.words[0].wordId,
  byWordId,
  byToken,
  expectedSecondStart: parsed.words[1].startFrame,
}));
"""
        res = _run_node_ts_zod_script(
            [
                "src/studio/tokens.ts",
                "src/pipeline/telemetry.schema.ts",
                "src/pipeline/telemetry.loader.ts",
                "src/pipeline/index.ts",
            ],
            trigger_tail,
            out_tts / "studio_telemetry.json",
            tmp_path / "_ts_compiled_trigger",
        )
        assert res["ok"] is True
        assert res["profile"] == "narrative-vo"
        assert res["firstWordId"] == "w_0001"
        assert res["byToken"] == res["expectedSecondStart"]
        assert res["byWordId"] == res["expectedSecondStart"] + 3

    # 3. Verify standalone --slug CLI parsers exist on color_grade.py and vision.py
    cg_args = build_color_grade_parser().parse_args(["--slug", "demo-slug", "--preset", "clean-neutral"])
    assert cg_args.slug == "demo-slug"
    vis_args = build_vision_parser().parse_args(["--slug", "demo-slug"])
    assert vis_args.slug == "demo-slug"
