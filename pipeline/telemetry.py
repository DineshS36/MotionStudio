"""Post-cut timestamp remapping, smart caption chunking, RMS envelope & telemetry compiler."""

from __future__ import annotations

import json
import math
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

import numpy as np

try:
    from .audio_dsp import AudioMasterStats, MediaProbeResult, probe_duration_ms
    from .smart_cut import EditDecisionList, RawWord
except ImportError:
    from audio_dsp import AudioMasterStats, MediaProbeResult, probe_duration_ms
    from smart_cut import EditDecisionList, RawWord

SCHEMA_VERSION = "1.0.0"


@dataclass(frozen=True)
class RemappedWord:
    id: int
    text: str
    start_ms: int
    end_ms: int
    start_frame: int
    end_frame: int
    confidence: float
    is_emphasis: bool


@dataclass(frozen=True)
class CaptionChunk:
    id: int
    text: str
    start_ms: int
    end_ms: int
    start_frame: int
    end_frame: int
    word_ids: list[int]


def ms_to_frame(ms: float, fps: int) -> int:
    return max(0, int(round((ms / 1000.0) * fps)))


def compute_audio_envelope(
    master_voice_wav: Path,
    *,
    fps: int,
    cut_duration_ms: int,
) -> tuple[list[float], list[float], list[int]]:
    """Compute per-frame normalized RMS (0..1) and emphasis peak frames (>1.35x rolling median)."""
    with wave.open(str(master_voice_wav), "rb") as wf:
        sr = wf.getframerate()
        nchannels = wf.getnchannels()
        nframes = wf.getnframes()
        raw_bytes = wf.readframes(nframes)

    samples = np.frombuffer(raw_bytes, dtype=np.int16).astype(np.float32) / 32768.0
    if nchannels > 1:
        samples = samples.reshape(-1, nchannels).mean(axis=1)

    frame_count = max(1, int(round(cut_duration_ms * fps / 1000.0)))
    rms_raw = np.zeros(frame_count, dtype=np.float32)

    for f in range(frame_count):
        s_idx = int(round(f * sr / fps))
        e_idx = int(round((f + 1) * sr / fps))
        if s_idx >= samples.size:
            break
        chunk = samples[s_idx : min(samples.size, max(s_idx + 1, e_idx))]
        if chunk.size > 0:
            rms_raw[f] = float(np.sqrt(np.mean(np.square(chunk))))

    max_rms = float(np.max(rms_raw)) if rms_raw.size > 0 else 0.0
    if max_rms <= 1e-6:
        return [0.0] * frame_count, [0.0] * frame_count, []

    rms_norm = np.clip(rms_raw / max_rms, 0.0, 1.0)

    # Rolling median baseline across ~1.5s window over active energy floor
    win = max(9, int(round(1.5 * fps)))
    if win % 2 == 0:
        win += 1
    half = win // 2
    positive_vals = rms_raw[rms_raw > max_rms * 0.05]
    speech_floor = float(np.median(positive_vals)) * 0.6 if positive_vals.size > 0 else max_rms * 0.15
    speech_floor = max(speech_floor, max_rms * 0.10)

    emphasis_candidates: list[int] = []
    for f in range(frame_count):
        lo = max(0, f - half)
        hi = min(frame_count, f + half + 1)
        window_slice = rms_raw[lo:hi]
        active_slice = window_slice[window_slice > max_rms * 0.04]
        baseline = float(np.median(active_slice)) if active_slice.size > 0 else speech_floor
        baseline = max(baseline, speech_floor)

        if rms_raw[f] > 1.35 * baseline:
            left_ok = f == 0 or rms_raw[f] >= rms_raw[f - 1]
            right_ok = f == frame_count - 1 or rms_raw[f] >= rms_raw[f + 1]
            if left_ok and right_ok:
                emphasis_candidates.append(f)

    # Suppress clustered emphasis triggers within ~0.35s cooldown
    min_spacing = max(3, int(round(0.35 * fps)))
    emphasis_frames: list[int] = []
    for f in emphasis_candidates:
        if not emphasis_frames or (f - emphasis_frames[-1]) >= min_spacing:
            emphasis_frames.append(f)
        elif rms_raw[f] > rms_raw[emphasis_frames[-1]]:
            emphasis_frames[-1] = f

    return (
        [round(float(v), 4) for v in rms_norm],
        [float(v) for v in rms_raw],
        emphasis_frames,
    )


def remap_words_post_cut(
    raw_words: list[RawWord],
    edl: EditDecisionList,
    *,
    fps: int,
    cut_duration_ms: int,
    emphasis_frames: list[int],
) -> list[RemappedWord]:
    """Remap raw-timeline words onto post-cut timestamps accounting for crossfade overlaps."""
    emphasis_set = set(emphasis_frames)
    kept = edl.kept_segments
    if not kept:
        return []

    remapped: list[RemappedWord] = []
    frame_count = max(1, int(round(cut_duration_ms * fps / 1000.0)))

    excluded_spans = [
        (seg.raw_start_ms, seg.raw_end_ms)
        for seg in edl.segments
        if not seg.kept and seg.reason == "excluded"
    ]

    for raw_idx, word in enumerate(raw_words):
        if raw_idx in edl.removed_filler_word_indices:
            continue

        midpoint = 0.5 * (word.raw_start_ms + word.raw_end_ms)
        if any(es <= midpoint <= ee for es, ee in excluded_spans):
            continue
        target_seg = None
        best_overlap = -1.0

        for seg in kept:
            r_start = seg.audio_raw_start_ms if seg.audio_raw_start_ms is not None else seg.raw_start_ms
            r_end = seg.audio_raw_end_ms if seg.audio_raw_end_ms is not None else seg.raw_end_ms
            if r_start <= midpoint <= r_end:
                target_seg = seg
                break
            overlap = min(r_end, float(word.raw_end_ms)) - max(r_start, float(word.raw_start_ms))
            if overlap > best_overlap:
                best_overlap = overlap
                target_seg = seg

        if target_seg is None or target_seg.cut_start_ms is None:
            continue
        if best_overlap <= 0 and not (
            (target_seg.audio_raw_start_ms or target_seg.raw_start_ms)
            <= midpoint
            <= (target_seg.audio_raw_end_ms or target_seg.raw_end_ms)
        ):
            continue

        r_start = (
            target_seg.audio_raw_start_ms
            if target_seg.audio_raw_start_ms is not None
            else target_seg.raw_start_ms
        )
        r_end = (
            target_seg.audio_raw_end_ms
            if target_seg.audio_raw_end_ms is not None
            else target_seg.raw_end_ms
        )
        seg_dur = max(0.0, r_end - r_start)
        rel_start = max(0.0, min(seg_dur, word.raw_start_ms - r_start))
        rel_end = max(rel_start, min(seg_dur, word.raw_end_ms - r_start))

        start_ms = max(0, min(cut_duration_ms, int(round(target_seg.cut_start_ms + rel_start))))
        end_ms = max(start_ms + 1, min(cut_duration_ms, int(round(target_seg.cut_start_ms + rel_end))))

        start_frame = min(frame_count - 1, ms_to_frame(start_ms, fps))
        end_frame = min(frame_count, max(start_frame + 1, ms_to_frame(end_ms, fps)))
        is_emph = any(f in emphasis_set for f in range(start_frame, end_frame + 1))

        remapped.append(
            RemappedWord(
                id=len(remapped),
                text=word.text,
                start_ms=start_ms,
                end_ms=end_ms,
                start_frame=start_frame,
                end_frame=end_frame,
                confidence=word.confidence,
                is_emphasis=is_emph,
            )
        )

    return remapped


def build_caption_chunks(
    words: list[RemappedWord],
    *,
    fps: int,
    max_caption_words: int = 4,
    pause_break_ms: int = 220,
) -> list[CaptionChunk]:
    """Group post-cut words into crisp caption beats breaking on punctuation or >220ms pauses."""
    if not words:
        return []

    max_words = max(1, max_caption_words)
    chunks: list[CaptionChunk] = []
    bucket: list[RemappedWord] = []

    def _flush() -> None:
        if not bucket:
            return
        chunks.append(
            CaptionChunk(
                id=len(chunks),
                text=" ".join(w.text for w in bucket),
                start_ms=bucket[0].start_ms,
                end_ms=bucket[-1].end_ms,
                start_frame=bucket[0].start_frame,
                end_frame=max(bucket[0].start_frame + 1, bucket[-1].end_frame),
                word_ids=[w.id for w in bucket],
            )
        )
        bucket.clear()

    for w in words:
        if bucket:
            gap_ms = w.start_ms - bucket[-1].end_ms
            if len(bucket) >= max_words or gap_ms > pause_break_ms:
                _flush()
        bucket.append(w)
        if w.text.endswith((".", ",", "?", "!", ";", ":")):
            _flush()

    _flush()
    return chunks


def _compute_pause_frames(
    rms_norm: list[float],
    words: list[RemappedWord],
) -> list[int]:
    active_frames: set[int] = set()
    for w in words:
        for f in range(w.start_frame, w.end_frame):
            active_frames.add(f)
    return [
        idx
        for idx, val in enumerate(rms_norm)
        if idx not in active_frames and val < 0.08
    ]


def _resolve_asset_path(file_path: Path, public_root: Optional[Path], out_dir: Path) -> str:
    if public_root is not None:
        try:
            return file_path.resolve().relative_to(public_root.resolve()).as_posix()
        except ValueError:
            pass
    try:
        return file_path.resolve().relative_to(out_dir.resolve()).as_posix()
    except ValueError:
        return file_path.name


def compile_telemetry(
    *,
    probe: MediaProbeResult,
    master_stats: AudioMasterStats,
    edl: EditDecisionList,
    raw_words: list[RawWord],
    clean_voice_wav: Path,
    master_voice_wav: Path,
    master_video_mp4: Optional[Path],
    cuts_json_path: Path,
    telemetry_json_path: Path,
    out_dir: Path,
    public_root: Optional[Path],
    fps: int,
    cut_config: dict[str, Any],
    max_caption_words: int = 4,
    profile: str = "creator-cam",
) -> dict[str, Any]:
    """Verify A/V sync tolerances, build telemetry structures, and write cuts.json + studio_telemetry.json."""
    actual_cut_ms = probe_duration_ms(master_voice_wav)
    frame_tolerance_ms = max(33.0, math.ceil(1000.0 / fps) + 1.0)
    audio_drift_ms = abs(actual_cut_ms - edl.expected_cut_ms)
    if audio_drift_ms > frame_tolerance_ms:
        raise RuntimeError(
            f"Post-cut audio duration drift exceeded 1-frame tolerance: "
            f"expected={edl.expected_cut_ms:.2f}ms actual={actual_cut_ms}ms "
            f"(diff={audio_drift_ms:.2f}ms > {frame_tolerance_ms:.2f}ms)"
        )

    if master_video_mp4 is not None:
        video_cut_ms = probe_duration_ms(master_video_mp4)
        av_drift_ms = abs(video_cut_ms - actual_cut_ms)
        if av_drift_ms > frame_tolerance_ms:
            raise RuntimeError(
                f"A/V sync drift exceeded 1-frame tolerance: "
                f"video={video_cut_ms}ms audio={actual_cut_ms}ms (diff={av_drift_ms}ms)"
            )

    rms_norm, _, emphasis_frames = compute_audio_envelope(
        master_voice_wav,
        fps=fps,
        cut_duration_ms=actual_cut_ms,
    )

    words = remap_words_post_cut(
        raw_words,
        edl,
        fps=fps,
        cut_duration_ms=actual_cut_ms,
        emphasis_frames=emphasis_frames,
    )
    captions = build_caption_chunks(
        words,
        fps=fps,
        max_caption_words=max_caption_words,
    )
    pause_frames = _compute_pause_frames(rms_norm, words)

    cuts_payload = [
        {
            "index": seg.index,
            "rawStartMs": round(seg.raw_start_ms, 2),
            "rawEndMs": round(seg.raw_end_ms, 2),
            "cutStartMs": round(seg.cut_start_ms, 2) if seg.cut_start_ms is not None else None,
            "cutEndMs": round(seg.cut_end_ms, 2) if seg.cut_end_ms is not None else None,
            "kept": seg.kept,
            "reason": seg.reason,
            **({"kind": "excluded"} if seg.reason == "excluded" else {}),
        }
        for seg in edl.segments
    ]

    cuts_json_path.parent.mkdir(parents=True, exist_ok=True)
    cuts_json_path.write_text(json.dumps(cuts_payload, indent=2), encoding="utf-8")

    if profile not in {"creator-cam", "narrative-vo"}:
        raise ValueError(f"Unsupported pipeline profile '{profile}'. Expected 'creator-cam' or 'narrative-vo'.")

    telemetry: dict[str, Any] = {
        "schemaVersion": SCHEMA_VERSION,
        "source": {
            "inputFile": probe.input_path.name,
            "mediaType": "video" if probe.has_video else "audio",
            "originalDurationMs": probe.duration_ms,
            "cutDurationMs": actual_cut_ms,
            "timeSavedMs": max(0, probe.duration_ms - actual_cut_ms),
            "fps": fps,
            "width": probe.width,
            "height": probe.height,
        },
        "processingMeta": {
            "profile": profile,
            "denoiseEngine": master_stats.denoise_engine,
            "vadEngine": edl.vad_engine,
            "asrModel": edl.asr_model,
            "preLufs": master_stats.pre_lufs,
            "postLufs": master_stats.post_lufs,
            "truePeakDb": master_stats.true_peak_db,
            "cutConfig": cut_config,
        },
        "assets": {
            "cleanVoicePath": _resolve_asset_path(clean_voice_wav, public_root, out_dir),
            "masterVoicePath": _resolve_asset_path(master_voice_wav, public_root, out_dir),
            "masterVideoPath": (
                _resolve_asset_path(master_video_mp4, public_root, out_dir)
                if master_video_mp4 is not None
                else None
            ),
            "cutsPath": _resolve_asset_path(cuts_json_path, public_root, out_dir),
        },
        "cuts": cuts_payload,
        "words": [
            {
                "id": w.id,
                "wordId": f"w_{w.id + 1:04d}",
                "text": w.text,
                "startMs": w.start_ms,
                "endMs": w.end_ms,
                "startFrame": w.start_frame,
                "endFrame": w.end_frame,
                "confidence": w.confidence,
                "isEmphasis": w.is_emphasis,
            }
            for w in words
        ],
        "captions": [
            {
                "id": c.id,
                "text": c.text,
                "startMs": c.start_ms,
                "endMs": c.end_ms,
                "startFrame": c.start_frame,
                "endFrame": c.end_frame,
                "wordIds": c.word_ids,
            }
            for c in captions
        ],
        "audioEnvelope": {
            "fps": fps,
            "frameCount": len(rms_norm),
            "rmsPerFrame": rms_norm,
            "emphasisFrames": emphasis_frames,
            "pauseFrames": pause_frames,
        },
    }

    telemetry_json_path.parent.mkdir(parents=True, exist_ok=True)
    telemetry_json_path.write_text(json.dumps(telemetry, indent=2), encoding="utf-8")
    return telemetry
