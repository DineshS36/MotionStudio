"""Silero VAD + faster-whisper alignment, smart-cut EDL engine, and FFmpeg crossfade renderer."""

from __future__ import annotations

import math
import os
import re
import shutil
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import numpy as np

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

from faster_whisper import WhisperModel  # noqa: E402
from faster_whisper.vad import VadOptions, get_speech_timestamps  # noqa: E402

try:  # noqa: E402
    from .audio_dsp import MediaProbeResult, probe_duration_ms, run_ffmpeg
except ImportError:  # noqa: E402
    from audio_dsp import MediaProbeResult, probe_duration_ms, run_ffmpeg

FILLER_TOKENS = frozenset({"um", "uh", "umm", "uhh", "er", "erm", "ah"})
MIN_KEEP_GAP_MS = 120
MIN_FILLER_ISOLATION_MS = 120


@dataclass(frozen=True)
class RawWord:
    text: str
    raw_start_ms: int
    raw_end_ms: int
    confidence: float


@dataclass(frozen=True)
class CutSegment:
    index: int
    raw_start_ms: float
    raw_end_ms: float
    cut_start_ms: Optional[float]
    cut_end_ms: Optional[float]
    kept: bool
    reason: str
    video_start_frame: Optional[int] = None
    video_end_frame: Optional[int] = None
    audio_raw_start_ms: Optional[float] = None
    audio_raw_end_ms: Optional[float] = None


@dataclass(frozen=True)
class EditDecisionList:
    total_raw_ms: int
    expected_cut_ms: float
    crossfade_ms: float
    segments: list[CutSegment]
    kept_segments: list[CutSegment]
    removed_filler_word_indices: frozenset[int]
    vad_engine: str
    asr_model: str


def _read_mono_wav_float32(wav_path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(wav_path), "rb") as wf:
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        framerate = wf.getframerate()
        nframes = wf.getnframes()
        raw_bytes = wf.readframes(nframes)
    if sampwidth != 2:
        raise ValueError(f"Expected 16-bit PCM WAV, got sample width {sampwidth} bytes: {wav_path}")
    samples = np.frombuffer(raw_bytes, dtype=np.int16).astype(np.float32) / 32768.0
    if channels > 1:
        samples = samples.reshape(-1, channels).mean(axis=1)
    return samples, framerate


def detect_speech_vad(
    wav_16k: Path,
    *,
    max_pause_ms: int = 350,
    threshold: float = 0.40,
) -> list[tuple[int, int]]:
    """Detect speech intervals (ms) using Silero VAD ONNX via faster-whisper."""
    audio_f32, sr = _read_mono_wav_float32(wav_16k)
    if sr != 16000:
        raise ValueError(f"Silero VAD expects 16kHz audio, got {sr}Hz")
    if audio_f32.size == 0:
        return []

    min_silence_ms = max(120, min(max_pause_ms - 80, max_pause_ms))
    options = VadOptions(
        threshold=threshold,
        min_speech_duration_ms=80,
        min_silence_duration_ms=min_silence_ms,
        speech_pad_ms=0,
    )
    chunks = get_speech_timestamps(audio_f32, options, sampling_rate=16000)
    intervals: list[tuple[int, int]] = []
    for chunk in chunks:
        start_ms = int(round(chunk["start"] * 1000.0 / 16000.0))
        end_ms = int(round(chunk["end"] * 1000.0 / 16000.0))
        if end_ms > start_ms:
            intervals.append((start_ms, end_ms))
    return intervals


def transcribe_words(
    wav_16k: Path,
    *,
    model_name: str = "base.en",
    max_pause_ms: int = 350,
) -> list[RawWord]:
    """Run faster-whisper int8 CPU alignment to extract word timestamps and confidences."""
    cpu_threads = min(8, max(2, os.cpu_count() or 4))
    model = WhisperModel(
        model_name,
        device="cpu",
        compute_type="int8",
        cpu_threads=cpu_threads,
    )
    segments, _ = model.transcribe(
        str(wav_16k),
        language="en",
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={
            "threshold": 0.40,
            "min_silence_duration_ms": max(120, max_pause_ms - 80),
        },
    )
    words: list[RawWord] = []
    for seg in segments:
        if not seg.words:
            continue
        for w in seg.words:
            token_text = (w.word or "").strip()
            if not token_text or not re.search(r"[a-zA-Z0-9]", token_text):
                continue
            start_ms = max(0, int(round(float(w.start) * 1000.0)))
            end_ms = max(start_ms + 20, int(round(float(w.end) * 1000.0)))
            conf = max(0.0, min(1.0, float(getattr(w, "probability", 1.0) or 1.0)))
            words.append(
                RawWord(
                    text=token_text,
                    raw_start_ms=start_ms,
                    raw_end_ms=end_ms,
                    confidence=round(conf, 4),
                )
            )
    return words


def parse_exclude_ranges(spec: Optional[str]) -> list[tuple[int, int]]:
    """Parse comma-separated 'start_ms-end_ms' ranges into sorted, merged tuples."""
    if not spec or not spec.strip():
        return []
    parsed: list[tuple[float, float]] = []
    for raw_part in spec.split(","):
        part = raw_part.strip()
        if not part:
            continue
        if "-" not in part:
            raise ValueError(f"Invalid --exclude-ranges token '{part}'. Expected 'start_ms-end_ms'.")
        pieces = part.split("-", 1)
        try:
            start_ms = int(pieces[0].strip())
            end_ms = int(pieces[1].strip())
        except ValueError as exc:
            raise ValueError(f"Non-integer --exclude-ranges bounds in '{part}'.") from exc
        if start_ms < 0 or end_ms <= start_ms:
            raise ValueError(
                f"Invalid --exclude-ranges span '{part}': require 0 <= start_ms < end_ms."
            )
        parsed.append((float(start_ms), float(end_ms)))
    return [(int(round(a)), int(round(b))) for a, b in _merge_intervals(parsed)]


def _merge_intervals(intervals: list[tuple[float, float]], max_gap: float = 0.0) -> list[tuple[float, float]]:
    if not intervals:
        return []
    ordered = sorted((min(a, b), max(a, b)) for a, b in intervals if b > a)
    if not ordered:
        return []
    merged: list[list[float]] = [[ordered[0][0], ordered[0][1]]]
    for start, end in ordered[1:]:
        if start - merged[-1][1] <= max_gap:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return [(a, b) for a, b in merged]


def _intervals_overlap_gap(gap_start: float, gap_end: float, forbidden: list[tuple[float, float]]) -> bool:
    for f_start, f_end in forbidden:
        if f_start < gap_end and f_end > gap_start:
            return True
    return False


def _subtract_intervals(
    base: list[tuple[float, float]],
    subtractions: list[tuple[float, float]],
) -> list[tuple[float, float]]:
    if not subtractions:
        return list(base)
    result = list(base)
    for sub_start, sub_end in _merge_intervals(subtractions):
        next_res: list[tuple[float, float]] = []
        for s, e in result:
            if sub_end <= s or sub_start >= e:
                next_res.append((s, e))
            else:
                if sub_start > s:
                    next_res.append((s, sub_start))
                if sub_end < e:
                    next_res.append((sub_end, e))
        result = next_res
    return result


def _find_isolated_fillers(
    raw_words: list[RawWord],
    total_duration_ms: int,
) -> tuple[list[tuple[float, float]], frozenset[int]]:
    non_filler_indices = [
        i
        for i, w in enumerate(raw_words)
        if re.sub(r"[^a-z]", "", w.text.lower()) not in FILLER_TOKENS
    ]
    filler_zones: list[tuple[float, float]] = []
    removed_indices: set[int] = set()

    for idx, word in enumerate(raw_words):
        norm = re.sub(r"[^a-z]", "", word.text.lower())
        if norm not in FILLER_TOKENS:
            continue

        prev_non = max((j for j in non_filler_indices if j < idx), default=None)
        next_non = min((j for j in non_filler_indices if j > idx), default=None)

        prev_ok = (
            prev_non is None
            or (word.raw_start_ms - raw_words[prev_non].raw_end_ms) >= MIN_FILLER_ISOLATION_MS
        )
        next_ok = (
            next_non is None
            or (raw_words[next_non].raw_start_ms - word.raw_end_ms) >= MIN_FILLER_ISOLATION_MS
        )

        if prev_ok and next_ok:
            # Clamp slightly away from surrounding real speech to protect adjacent syllables
            safe_start = max(
                0.0 if prev_non is None else raw_words[prev_non].raw_end_ms + 80.0,
                float(word.raw_start_ms - 15),
            )
            safe_end = min(
                float(total_duration_ms)
                if next_non is None
                else raw_words[next_non].raw_start_ms - 80.0,
                float(word.raw_end_ms + 15),
            )
            if safe_end > safe_start + 20.0:
                filler_zones.append((safe_start, safe_end))
                removed_indices.add(idx)

    return _merge_intervals(filler_zones), frozenset(removed_indices)


def build_edit_decision_list(
    *,
    total_duration_ms: int,
    vad_intervals_ms: list[tuple[int, int]],
    raw_words: list[RawWord],
    has_video: bool,
    fps: float,
    cut_silence: bool,
    cut_fillers: bool,
    max_pause_ms: int = 350,
    pad_lead_ms: int = 90,
    pad_tail_ms: int = 110,
    crossfade_ms: int = 15,
    exclude_ranges_ms: Optional[list[tuple[int, int]]] = None,
    vad_engine: str = "silero-vad-onnx",
    asr_model: str = "faster-whisper-base.en-int8",
) -> EditDecisionList:
    """Build deterministic, frame-aligned, crossfade-compensated EDL from VAD + ASR + take exclusions."""
    if total_duration_ms <= 0:
        raise ValueError(f"total_duration_ms must be positive, got {total_duration_ms}")

    min_seg_ms = max(70.0, 2.0 * crossfade_ms + 25.0)
    if has_video:
        min_seg_ms = max(min_seg_ms, (2.0 * 1000.0 / fps) + crossfade_ms + 5.0)

    excluded_zones = _merge_intervals(
        [
            (max(0.0, float(a)), min(float(total_duration_ms), float(b)))
            for a, b in (exclude_ranges_ms or [])
            if min(float(total_duration_ms), float(b)) > max(0.0, float(a))
        ]
    )

    filler_zones, removed_filler_indices = (
        _find_isolated_fillers(raw_words, total_duration_ms)
        if cut_fillers
        else ([], frozenset())
    )

    if not cut_silence and not cut_fillers:
        kept_raw: list[tuple[float, float]] = [(0.0, float(total_duration_ms))]
    elif not cut_silence and cut_fillers:
        kept_raw = _subtract_intervals([(0.0, float(total_duration_ms))], filler_zones)
        kept_raw = [(a, b) for a, b in kept_raw if (b - a) >= min_seg_ms]
        if not kept_raw and not excluded_zones:
            kept_raw = [(0.0, float(total_duration_ms))]
    else:
        non_filler_word_spans = [
            (float(w.raw_start_ms), float(w.raw_end_ms))
            for i, w in enumerate(raw_words)
            if i not in removed_filler_indices and (w.confidence >= 0.20 or not vad_intervals_ms)
        ]
        speech_base = _merge_intervals(
            [(float(a), float(b)) for a, b in vad_intervals_ms] + non_filler_word_spans,
            max_gap=0.0,
        )

        if not speech_base:
            kept_raw = [(0.0, float(total_duration_ms))]
        else:
            # Merge speech intervals separated by natural pauses <= max_pause_ms (unless a filler sits inside)
            merged_pauses: list[tuple[float, float]] = [speech_base[0]]
            for s, e in speech_base[1:]:
                prev_s, prev_e = merged_pauses[-1]
                if (s - prev_e) <= max_pause_ms and not _intervals_overlap_gap(prev_e, s, filler_zones):
                    merged_pauses[-1] = (prev_s, max(prev_e, e))
                else:
                    merged_pauses.append((s, e))

            # Remove isolated fillers before breath padding
            without_fillers = _subtract_intervals(merged_pauses, filler_zones)

            # Apply lead/tail breath padding without expanding back into removed filler zones
            padded: list[tuple[float, float]] = []
            for s, e in without_fillers:
                if (e - s) < 35.0 and not any(
                    ws < e and we > s for ws, we in non_filler_word_spans
                ):
                    continue
                lead_bound = max(
                    [0.0] + [fe for _, fe in filler_zones if fe <= s]
                )
                tail_bound = min(
                    [float(total_duration_ms)] + [fs for fs, _ in filler_zones if fs >= e]
                )
                ps = max(lead_bound, s - pad_lead_ms)
                pe = min(tail_bound, e + pad_tail_ms)
                if pe > ps:
                    padded.append((ps, pe))

            # Merge overlapping or tiny-gap (<120ms) segments unless separated by a filler cut
            final_kept: list[tuple[float, float]] = []
            for s, e in sorted(padded):
                if not final_kept:
                    final_kept.append((s, e))
                    continue
                prev_s, prev_e = final_kept[-1]
                if (s - prev_e) < MIN_KEEP_GAP_MS and not _intervals_overlap_gap(
                    prev_e, s, filler_zones
                ):
                    final_kept[-1] = (prev_s, max(prev_e, e))
                else:
                    final_kept.append((s, e))

            kept_raw = [(a, b) for a, b in final_kept if (b - a) >= min_seg_ms]
            if not kept_raw and not excluded_zones:
                kept_raw = [(0.0, float(total_duration_ms))]

    if excluded_zones:
        kept_raw = _subtract_intervals(kept_raw, excluded_zones)
        kept_raw = [(a, b) for a, b in kept_raw if (b - a) >= min_seg_ms]
        if not kept_raw:
            raise ValueError("All timeline segments were removed by --exclude-ranges; nothing remains to render.")

    # Map kept segments to exact CFR frame boundaries (if video) and crossfade timeline
    n_kept = len(kept_raw)
    effective_xfade = float(crossfade_ms) if n_kept > 1 and crossfade_ms > 0 else 0.0
    max_video_frames = int(math.floor(total_duration_ms * fps / 1000.0)) if has_video else 0

    kept_segments: list[CutSegment] = []
    cut_cursor_ms = 0.0

    for k, (raw_s, raw_e) in enumerate(kept_raw):
        is_last = k == n_kept - 1
        if has_video:
            v_start_frame = min(
                max(0, max_video_frames - 2),
                max(0, int(round(raw_s * fps / 1000.0))),
            )
            a_start_ms = v_start_frame * 1000.0 / fps
            if not is_last:
                nominal_dur_ms = max(
                    2.0 * 1000.0 / fps,
                    (raw_e - a_start_ms) - effective_xfade,
                )
                n_frames = max(2, int(round(nominal_dur_ms * fps / 1000.0)))
                next_raw_start = kept_raw[k + 1][0]
                max_frames_before_next = max(
                    2,
                    int(math.floor((next_raw_start - a_start_ms - effective_xfade) * fps / 1000.0))
                    if next_raw_start > a_start_ms + effective_xfade + (2.0 * 1000.0 / fps)
                    else n_frames,
                )
                n_frames = min(n_frames, max_frames_before_next)
                v_end_frame = min(max_video_frames, v_start_frame + n_frames)
                step_ms = (v_end_frame - v_start_frame) * 1000.0 / fps
                a_end_ms = min(float(total_duration_ms), a_start_ms + step_ms + effective_xfade)
                seg_dur_ms = a_end_ms - a_start_ms
                cut_s = cut_cursor_ms
                cut_e = cut_cursor_ms + seg_dur_ms
                cut_cursor_ms += step_ms
            else:
                v_end_frame = min(
                    max_video_frames,
                    max(v_start_frame + 2, int(round(raw_e * fps / 1000.0))),
                )
                a_end_ms = min(float(total_duration_ms), v_end_frame * 1000.0 / fps)
                if a_end_ms <= a_start_ms:
                    a_end_ms = float(total_duration_ms)
                seg_dur_ms = a_end_ms - a_start_ms
                cut_s = cut_cursor_ms
                cut_e = cut_cursor_ms + seg_dur_ms
                cut_cursor_ms = cut_e

            kept_segments.append(
                CutSegment(
                    index=0,
                    raw_start_ms=round(a_start_ms, 2),
                    raw_end_ms=round(a_end_ms, 2),
                    cut_start_ms=round(cut_s, 2),
                    cut_end_ms=round(cut_e, 2),
                    kept=True,
                    reason="speech",
                    video_start_frame=v_start_frame,
                    video_end_frame=v_end_frame,
                    audio_raw_start_ms=a_start_ms,
                    audio_raw_end_ms=a_end_ms,
                )
            )
        else:
            seg_dur_ms = raw_e - raw_s
            cut_s = cut_cursor_ms
            cut_e = cut_cursor_ms + seg_dur_ms
            if not is_last:
                cut_cursor_ms += max(0.0, seg_dur_ms - effective_xfade)
            else:
                cut_cursor_ms = cut_e

            kept_segments.append(
                CutSegment(
                    index=0,
                    raw_start_ms=round(raw_s, 2),
                    raw_end_ms=round(raw_e, 2),
                    cut_start_ms=round(cut_s, 2),
                    cut_end_ms=round(cut_e, 2),
                    kept=True,
                    reason="speech",
                    audio_raw_start_ms=raw_s,
                    audio_raw_end_ms=raw_e,
                )
            )

    # Partition [0, total_duration_ms] completely into kept + removed (silence/filler) segments
    all_segments: list[CutSegment] = []
    raw_cursor = 0.0

    def _emit_removed_span(span_start: float, span_end: float) -> None:
        if span_end - span_start <= 1.0:
            return
        overlapping_excluded = [
            (max(span_start, es), min(span_end, ee))
            for es, ee in excluded_zones
            if ee > span_start and es < span_end
        ]
        overlapping_fillers = [
            (max(span_start, fs), min(span_end, fe))
            for fs, fe in filler_zones
            if fe > span_start and fs < span_end
        ]
        # Excluded zones take priority over fillers/silences if overlapping
        remaining_fillers = _subtract_intervals(overlapping_fillers, overlapping_excluded)
        labeled_spans: list[tuple[float, float, str]] = [
            (s, e, "excluded") for s, e in overlapping_excluded
        ] + [
            (s, e, "filler") for s, e in remaining_fillers
        ]
        labeled_spans.sort(key=lambda item: item[0])

        if not labeled_spans:
            all_segments.append(
                CutSegment(
                    index=len(all_segments),
                    raw_start_ms=round(span_start, 2),
                    raw_end_ms=round(span_end, 2),
                    cut_start_ms=None,
                    cut_end_ms=None,
                    kept=False,
                    reason="silence",
                )
            )
            return

        cur = span_start
        for ls, le, label in labeled_spans:
            if ls - cur > 1.0:
                all_segments.append(
                    CutSegment(
                        index=len(all_segments),
                        raw_start_ms=round(cur, 2),
                        raw_end_ms=round(ls, 2),
                        cut_start_ms=None,
                        cut_end_ms=None,
                        kept=False,
                        reason="silence",
                    )
                )
            if le - ls > 1.0:
                all_segments.append(
                    CutSegment(
                        index=len(all_segments),
                        raw_start_ms=round(ls, 2),
                        raw_end_ms=round(le, 2),
                        cut_start_ms=None,
                        cut_end_ms=None,
                        kept=False,
                        reason=label,
                    )
                )
            cur = max(cur, le)
        if span_end - cur > 1.0:
            all_segments.append(
                CutSegment(
                    index=len(all_segments),
                    raw_start_ms=round(cur, 2),
                    raw_end_ms=round(span_end, 2),
                    cut_start_ms=None,
                    cut_end_ms=None,
                    kept=False,
                    reason="silence",
                )
            )

    indexed_kept: list[CutSegment] = []
    for kseg in kept_segments:
        if kseg.raw_start_ms > raw_cursor:
            _emit_removed_span(raw_cursor, kseg.raw_start_ms)
        indexed = CutSegment(
            index=len(all_segments),
            raw_start_ms=kseg.raw_start_ms,
            raw_end_ms=kseg.raw_end_ms,
            cut_start_ms=kseg.cut_start_ms,
            cut_end_ms=kseg.cut_end_ms,
            kept=True,
            reason="speech",
            video_start_frame=kseg.video_start_frame,
            video_end_frame=kseg.video_end_frame,
            audio_raw_start_ms=kseg.audio_raw_start_ms,
            audio_raw_end_ms=kseg.audio_raw_end_ms,
        )
        all_segments.append(indexed)
        indexed_kept.append(indexed)
        raw_cursor = max(raw_cursor, kseg.raw_end_ms)

    if total_duration_ms - raw_cursor > 1.0:
        _emit_removed_span(raw_cursor, float(total_duration_ms))

    return EditDecisionList(
        total_raw_ms=total_duration_ms,
        expected_cut_ms=round(cut_cursor_ms, 2),
        crossfade_ms=effective_xfade,
        segments=all_segments,
        kept_segments=indexed_kept,
        removed_filler_word_indices=removed_filler_indices,
        vad_engine=vad_engine,
        asr_model=asr_model,
    )


def _filter_complex_args(filter_text: str, script_path: Path) -> list[str]:
    """Use inline -filter_complex for compact graphs and -/filter_complex script for huge EDLs."""
    if len(filter_text) < 12000:
        return ["-filter_complex", filter_text]
    script_path.write_text(filter_text, encoding="utf-8")
    return ["-/filter_complex", str(script_path)]


def render_smart_cut_audio(
    clean_voice_wav: Path,
    out_master_voice_wav: Path,
    edl: EditDecisionList,
    *,
    work_dir: Optional[Path] = None,
) -> Path:
    """Slice clean_voice.wav along kept EDL segments and stitch with triangular crossfades."""
    out_master_voice_wav.parent.mkdir(parents=True, exist_ok=True)
    kept = edl.kept_segments
    if (
        len(kept) == 1
        and kept[0].raw_start_ms <= 1.0
        and abs(kept[0].raw_end_ms - edl.total_raw_ms) <= 2.0
    ):
        shutil.copy2(clean_voice_wav, out_master_voice_wav)
        return out_master_voice_wav

    tmp_dir = work_dir or out_master_voice_wav.parent
    tmp_dir.mkdir(parents=True, exist_ok=True)
    filter_lines: list[str] = []

    for i, seg in enumerate(kept):
        s_sec = (seg.audio_raw_start_ms if seg.audio_raw_start_ms is not None else seg.raw_start_ms) / 1000.0
        e_sec = (seg.audio_raw_end_ms if seg.audio_raw_end_ms is not None else seg.raw_end_ms) / 1000.0
        filter_lines.append(
            f"[0:a]atrim=start={s_sec:.6f}:end={e_sec:.6f},asetpts=PTS-STARTPTS[a{i}]"
        )

    if len(kept) == 1:
        filter_lines.append("[a0]anull[aout]")
    else:
        xfade_sec = max(0.001, edl.crossfade_ms / 1000.0)
        prev_label = "[a0]"
        for i in range(1, len(kept)):
            out_label = "[aout]" if i == len(kept) - 1 else f"[m{i}]"
            if edl.crossfade_ms > 0:
                filter_lines.append(
                    f"{prev_label}[a{i}]acrossfade=d={xfade_sec:.6f}:c1=tri:c2=tri{out_label}"
                )
            else:
                filter_lines.append(f"{prev_label}[a{i}]concat=n=2:v=0:a=1{out_label}")
            prev_label = out_label

    script_path = tmp_dir / "_cut_audio_filter.txt"
    fc_args = _filter_complex_args(";\n".join(filter_lines), script_path)

    try:
        run_ffmpeg(
            [
                "-y",
                "-i",
                str(clean_voice_wav),
                *fc_args,
                "-map",
                "[aout]",
                "-acodec",
                "pcm_s16le",
                "-ar",
                "48000",
                "-ac",
                "1",
                str(out_master_voice_wav),
            ]
        )
    finally:
        script_path.unlink(missing_ok=True)

    return out_master_voice_wav


def render_smart_cut_video(
    probe: MediaProbeResult,
    master_voice_wav: Path,
    out_master_video_mp4: Path,
    edl: EditDecisionList,
    *,
    fps: int,
    work_dir: Optional[Path] = None,
    grade_filter: Optional[str] = None,
) -> Path:
    """Render CFR-locked, fast-decode H.264 master_video.mp4 synced to master_voice.wav."""
    if not probe.has_video:
        raise ValueError("Cannot render master_video.mp4 without a video stream.")

    out_master_video_mp4.parent.mkdir(parents=True, exist_ok=True)
    tmp_dir = work_dir or out_master_video_mp4.parent
    tmp_dir.mkdir(parents=True, exist_ok=True)

    kept = edl.kept_segments
    is_full_passthrough = (
        len(kept) == 1
        and kept[0].raw_start_ms <= 1.0
        and abs(kept[0].raw_end_ms - edl.total_raw_ms) <= 40.0
    )

    grade_suffix = f",{grade_filter}" if grade_filter else ""
    if is_full_passthrough:
        vf_expr = f"[0:v]fps={fps},setpts=PTS-STARTPTS{grade_suffix}[vout]"
    else:
        select_terms = []
        for seg in kept:
            v_start = seg.video_start_frame if seg.video_start_frame is not None else 0
            v_end = seg.video_end_frame if seg.video_end_frame is not None else v_start + 1
            if v_end > v_start:
                select_terms.append(f"between(n,{v_start},{v_end - 1})")
        if not select_terms:
            vf_expr = f"[0:v]fps={fps},setpts=PTS-STARTPTS{grade_suffix}[vout]"
        else:
            joined = "+".join(select_terms)
            vf_expr = f"[0:v]fps={fps},select='{joined}',setpts=N/FRAME_RATE/TB{grade_suffix}[vout]"

    script_path = tmp_dir / "_cut_video_filter.txt"
    fc_args = _filter_complex_args(vf_expr, script_path)

    audio_dur_ms = probe_duration_ms(master_voice_wav)
    try:
        run_ffmpeg(
            [
                "-y",
                "-i",
                str(probe.input_path),
                "-i",
                str(master_voice_wav),
                *fc_args,
                "-map",
                "[vout]",
                "-map",
                "1:a",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "16",
                "-pix_fmt",
                "yuv420p",
                "-tune",
                "fastdecode",
                "-fps_mode",
                "cfr",
                "-r",
                str(fps),
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-ar",
                "48000",
                "-t",
                f"{audio_dur_ms / 1000.0:.6f}",
                "-movflags",
                "+faststart",
                str(out_master_video_mp4),
            ]
        )
    finally:
        script_path.unlink(missing_ok=True)

    return out_master_video_mp4
