"""Broadcast-grade audio extraction, denoising, and two-pass EBU R128 mastering."""

from __future__ import annotations

import importlib
import json
import math
import re
import shutil
import subprocess
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path
from typing import Optional


@dataclass(frozen=True)
class MediaProbeResult:
    input_path: Path
    has_video: bool
    has_audio: bool
    duration_ms: int
    fps: float
    is_vfr: bool
    width: Optional[int]
    height: Optional[int]
    video_codec: Optional[str]
    audio_codec: Optional[str]


@dataclass(frozen=True)
class AudioMasterStats:
    denoise_engine: str
    pre_lufs: float
    post_lufs: float
    true_peak_db: float


def run_ffmpeg(args: list[str], *, capture: bool = True) -> subprocess.CompletedProcess[str]:
    """Execute FFmpeg with deterministic non-interactive flags and clear error reporting."""
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", *args]
    proc = subprocess.run(
        cmd,
        check=False,
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=capture,
    )
    if proc.returncode != 0:
        stderr_tail = (proc.stderr or "").strip()[-1600:]
        raise RuntimeError(f"FFmpeg command failed ({proc.returncode}): {' '.join(cmd)}\n{stderr_tail}")
    return proc


def run_ffprobe(args: list[str]) -> subprocess.CompletedProcess[str]:
    """Execute FFprobe with deterministic flags."""
    cmd = ["ffprobe", "-v", "error", *args]
    proc = subprocess.run(
        cmd,
        check=False,
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
    )
    if proc.returncode != 0:
        stderr_tail = (proc.stderr or "").strip()[-1000:]
        raise RuntimeError(f"FFprobe command failed ({proc.returncode}): {' '.join(cmd)}\n{stderr_tail}")
    return proc


def _parse_fps(rate_str: Optional[str]) -> float:
    if not rate_str or rate_str in {"0/0", "N/A"}:
        return 0.0
    try:
        return float(Fraction(rate_str))
    except (ValueError, ZeroDivisionError):
        return 0.0


def probe_duration_ms(media_path: Path) -> int:
    """Measure exact container duration in milliseconds via ffprobe."""
    proc = run_ffprobe(
        [
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(media_path),
        ]
    )
    raw = proc.stdout.strip()
    if not raw or raw == "N/A":
        raise RuntimeError(f"Could not read duration from media file: {media_path}")
    seconds = float(raw)
    if not math.isfinite(seconds) or seconds <= 0:
        raise RuntimeError(f"Invalid media duration ({raw}) for: {media_path}")
    return int(round(seconds * 1000.0))


def probe_media(input_path: Path) -> MediaProbeResult:
    """Inspect media streams, resolution, duration, and VFR status via ffprobe."""
    if not input_path.is_file():
        raise FileNotFoundError(f"Input media not found: {input_path}")

    proc = run_ffprobe(["-show_format", "-show_streams", "-of", "json", str(input_path)])
    data = json.loads(proc.stdout)
    streams = data.get("streams", [])
    fmt = data.get("format", {})

    video_stream = next(
        (
            s
            for s in streams
            if s.get("codec_type") == "video"
            and int(s.get("disposition", {}).get("attached_pic", 0)) != 1
        ),
        None,
    )
    audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    duration_sec = 0.0
    for candidate in (
        fmt.get("duration"),
        video_stream.get("duration") if video_stream else None,
        audio_stream.get("duration") if audio_stream else None,
    ):
        if candidate is not None and candidate != "N/A":
            try:
                val = float(candidate)
                if math.isfinite(val) and val > 0:
                    duration_sec = val
                    break
            except ValueError:
                continue

    if duration_sec <= 0:
        raise RuntimeError(f"Input media has invalid or zero duration: {input_path}")

    r_fps = _parse_fps(video_stream.get("r_frame_rate")) if video_stream else 0.0
    avg_fps = _parse_fps(video_stream.get("avg_frame_rate")) if video_stream else 0.0
    is_vfr = bool(video_stream and r_fps > 0 and avg_fps > 0 and abs(r_fps - avg_fps) > 0.05)

    return MediaProbeResult(
        input_path=input_path,
        has_video=video_stream is not None,
        has_audio=audio_stream is not None,
        duration_ms=int(round(duration_sec * 1000.0)),
        fps=avg_fps or r_fps,
        is_vfr=is_vfr,
        width=int(video_stream["width"]) if video_stream and video_stream.get("width") else None,
        height=int(video_stream["height"]) if video_stream and video_stream.get("height") else None,
        video_codec=video_stream.get("codec_name") if video_stream else None,
        audio_codec=audio_stream.get("codec_name") if audio_stream else None,
    )


def extract_mono_wav(input_path: Path, out_wav: Path, sample_rate: int = 48000) -> Path:
    """Extract deterministic PCM s16le mono WAV at target sample rate."""
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    run_ffmpeg(
        [
            "-y",
            "-i",
            str(input_path),
            "-vn",
            "-acodec",
            "pcm_s16le",
            "-ar",
            str(sample_rate),
            "-ac",
            "1",
            str(out_wav),
        ]
    )
    return out_wav


def downsample_wav(input_wav: Path, out_wav: Path, sample_rate: int = 16000) -> Path:
    """Convert WAV to 16kHz mono PCM for VAD and Whisper alignment."""
    return extract_mono_wav(input_wav, out_wav, sample_rate=sample_rate)


def is_deepfilter_available() -> bool:
    """Check whether DeepFilterNet3 and its PyTorch/torchaudio runtime load cleanly."""
    try:
        if importlib.util.find_spec("df") is None:
            return False
        df_enhance = importlib.import_module("df.enhance")
        return hasattr(df_enhance, "enhance") and hasattr(df_enhance, "init_df")
    except Exception:
        return False


def _run_deepfilter(in_wav: Path, out_wav: Path) -> None:
    df_enhance = importlib.import_module("df.enhance")
    df_io = importlib.import_module("df.io")
    model, df_state, _ = df_enhance.init_df()
    audio, _ = df_io.load_audio(str(in_wav), sr=df_state.sr())
    enhanced = df_enhance.enhance(model, df_state, audio)
    tmp_df = out_wav.with_suffix(".df_tmp.wav")
    df_io.save_audio(str(tmp_df), enhanced, df_state.sr())
    extract_mono_wav(tmp_df, out_wav, sample_rate=48000)
    tmp_df.unlink(missing_ok=True)


def apply_denoise(in_wav: Path, out_wav: Path, mode: str = "auto") -> str:
    """Apply neural DeepFilterNet3 or FFmpeg studio denoise chain, returning active engine name."""
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    normalized_mode = mode.lower().strip()

    if normalized_mode == "off":
        shutil.copy2(in_wav, out_wav)
        return "off"

    if normalized_mode == "deepfilter":
        if not is_deepfilter_available():
            raise RuntimeError(
                "Denoise mode 'deepfilter' requested, but DeepFilterNet3 (df + torch + torchaudio) "
                "is not available in this Python environment. Use '--denoise auto' or '--denoise ffmpeg'."
            )
        _run_deepfilter(in_wav, out_wav)
        return "deepfilter3"

    if normalized_mode == "auto" and is_deepfilter_available():
        try:
            _run_deepfilter(in_wav, out_wav)
            return "deepfilter3"
        except Exception:
            pass

    if normalized_mode not in {"auto", "ffmpeg"}:
        raise ValueError(f"Unsupported denoise mode: {mode}")

    # Studio FFmpeg fallback: adaptive FFT spectral denoise with gain smoothing
    # Note: FFmpeg 9.0 Windows anlmdn segfaults/corrupts heap (0xC0000374) on digital silence frames.
    filter_chain = "afftdn=nf=-42:nr=12:nt=w:tn=1:gs=15"
    run_ffmpeg(
        [
            "-y",
            "-i",
            str(in_wav),
            "-af",
            filter_chain,
            "-acodec",
            "pcm_s16le",
            "-ar",
            "48000",
            "-ac",
            "1",
            str(out_wav),
        ]
    )
    return "ffmpeg-afftdn"


def _parse_loudnorm_json(stderr_text: str) -> dict[str, str]:
    matches = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", stderr_text, flags=re.DOTALL)
    if not matches:
        raise RuntimeError(f"Failed to parse FFmpeg loudnorm JSON output.\n{stderr_text[-800:]}")
    return json.loads(matches[-1])


def _safe_float(raw: object, fallback: float) -> float:
    try:
        val = float(str(raw))
        return val if math.isfinite(val) else fallback
    except (TypeError, ValueError):
        return fallback


def measure_loudness(
    wav_path: Path,
    target_lufs: float = -14.0,
    true_peak: float = -1.5,
    lra: float = 11.0,
) -> dict[str, str]:
    """Run FFmpeg EBU R128 loudnorm measurement pass and return parsed JSON fields."""
    proc = run_ffmpeg(
        [
            "-i",
            str(wav_path),
            "-af",
            f"loudnorm=I={target_lufs}:TP={true_peak}:LRA={lra}:print_format=json",
            "-f",
            "null",
            "-",
        ]
    )
    return _parse_loudnorm_json(proc.stderr)


def master_audio(
    raw_wav: Path,
    out_clean_voice_wav: Path,
    *,
    denoise_mode: str = "auto",
    target_lufs: float = -14.0,
    work_dir: Optional[Path] = None,
) -> AudioMasterStats:
    """Run denoise, acoustic clarity EQ/comp/de-ess/limiter, and two-pass EBU R128 mastering."""
    tmp_dir = work_dir or out_clean_voice_wav.parent
    tmp_dir.mkdir(parents=True, exist_ok=True)
    out_clean_voice_wav.parent.mkdir(parents=True, exist_ok=True)

    denoised_wav = tmp_dir / "_tmp_denoised.wav"
    pre_master_wav = tmp_dir / "_tmp_pre_master.wav"

    raw_stats = measure_loudness(raw_wav, target_lufs=target_lufs)
    pre_lufs = _safe_float(raw_stats.get("input_i"), -70.0)

    denoise_engine = apply_denoise(raw_wav, denoised_wav, mode=denoise_mode)

    # Broadcast voice chain: rumble highpass, mud cut, clarity boost, subtle de-ess, comp, limiter
    voice_chain = (
        "highpass=f=80,"
        "equalizer=f=250:t=q:w=1.2:g=-2.5,"
        "equalizer=f=3500:t=q:w=1.4:g=2.0,"
        "deesser=i=0.25:m=0.5:f=0.5:s=o,"
        "acompressor=threshold=-20dB:ratio=3:attack=12:release=140:makeup=2,"
        "alimiter=limit=0.95:attack=5:release=50:level=disabled"
    )
    run_ffmpeg(
        [
            "-y",
            "-i",
            str(denoised_wav),
            "-af",
            voice_chain,
            "-acodec",
            "pcm_s16le",
            "-ar",
            "48000",
            "-ac",
            "1",
            str(pre_master_wav),
        ]
    )

    pass1 = measure_loudness(pre_master_wav, target_lufs=target_lufs, true_peak=-1.5, lra=11.0)
    measured_i = _safe_float(pass1.get("input_i"), -99.0)

    if measured_i <= -70.0:
        shutil.copy2(pre_master_wav, out_clean_voice_wav)
        post_lufs = measured_i
        true_peak_db = _safe_float(pass1.get("input_tp"), -99.0)
    else:
        pass2_filter = (
            f"loudnorm=I={target_lufs}:TP=-1.5:LRA=11:"
            f"measured_I={pass1['input_i']}:measured_TP={pass1['input_tp']}:"
            f"measured_LRA={pass1['input_lra']}:measured_thresh={pass1['input_thresh']}:"
            f"offset={pass1['target_offset']}:linear=true:print_format=json"
        )
        pass2_proc = run_ffmpeg(
            [
                "-y",
                "-i",
                str(pre_master_wav),
                "-af",
                pass2_filter,
                "-acodec",
                "pcm_s16le",
                "-ar",
                "48000",
                "-ac",
                "1",
                str(out_clean_voice_wav),
            ]
        )
        pass2_json = _parse_loudnorm_json(pass2_proc.stderr)
        post_lufs = _safe_float(pass2_json.get("output_i"), target_lufs)
        true_peak_db = _safe_float(pass2_json.get("output_tp"), -1.5)

    denoised_wav.unlink(missing_ok=True)
    pre_master_wav.unlink(missing_ok=True)

    return AudioMasterStats(
        denoise_engine=denoise_engine,
        pre_lufs=round(pre_lufs, 2),
        post_lufs=round(post_lufs, 2),
        true_peak_db=round(true_peak_db, 2),
    )


def verify_and_trim_master_loudness(
    master_wav: Path,
    *,
    target_lufs: float = -14.0,
    tolerance_lu: float = 0.6,
) -> tuple[float, float]:
    """Ensure post-cut master audio hits target LUFS without altering sample duration."""
    stats = measure_loudness(master_wav, target_lufs=target_lufs, true_peak=-1.5, lra=11.0)
    measured_i = _safe_float(stats.get("input_i"), -99.0)
    measured_tp = _safe_float(stats.get("input_tp"), -99.0)

    if measured_i <= -70.0:
        return round(measured_i, 2), round(measured_tp, 2)

    if abs(measured_i - target_lufs) > tolerance_lu:
        delta_db = max(-18.0, min(18.0, target_lufs - measured_i))
        tmp_trimmed = master_wav.with_suffix(".trim_tmp.wav")
        run_ffmpeg(
            [
                "-y",
                "-i",
                str(master_wav),
                "-af",
                f"volume={delta_db:.3f}dB,alimiter=limit=0.89:attack=5:release=50:level=disabled",
                "-acodec",
                "pcm_s16le",
                "-ar",
                "48000",
                "-ac",
                "1",
                str(tmp_trimmed),
            ]
        )
        tmp_trimmed.replace(master_wav)
        stats = measure_loudness(master_wav, target_lufs=target_lufs, true_peak=-1.5, lra=11.0)
        measured_i = _safe_float(stats.get("input_i"), measured_i)
        measured_tp = _safe_float(stats.get("input_tp"), measured_tp)

    return round(measured_i, 2), round(measured_tp, 2)
