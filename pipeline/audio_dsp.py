"""Broadcast-grade audio extraction, denoising, and two-pass EBU R128 mastering."""

from __future__ import annotations

import importlib
import json
import logging
import math
import re
import shutil
import subprocess
import sys
import time
import wave
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path
from typing import Optional

import numpy as np

try:
    from .download_models import MODELS_DIR, ONNX_MODEL_REGISTRY, supports_dpdfnet
except ImportError:
    from download_models import MODELS_DIR, ONNX_MODEL_REGISTRY, supports_dpdfnet

logger = logging.getLogger(__name__)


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
    denoise_elapsed_sec: float = 0.0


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


def read_pcm16_mono_wav(wav_path: Path) -> tuple[np.ndarray, int]:
    """Read 16-bit PCM WAV as mono float32 samples in [-1.0, 1.0] and sample rate."""
    with wave.open(str(wav_path), "rb") as wf:
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        sample_rate = wf.getframerate()
        nframes = wf.getnframes()
        raw_bytes = wf.readframes(nframes)
    if sampwidth != 2:
        raise ValueError(f"Expected 16-bit PCM WAV, got {sampwidth * 8}-bit: {wav_path}")
    samples = np.frombuffer(raw_bytes, dtype=np.int16).astype(np.float32) / 32768.0
    if channels > 1:
        samples = samples.reshape(-1, channels).mean(axis=1)
    return samples, sample_rate


def write_pcm16_mono_wav(wav_path: Path, samples: np.ndarray, sample_rate: int = 48000) -> Path:
    """Write mono float32 samples safely clipped to [-1.0, 1.0] as 16-bit PCM WAV."""
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(np.asarray(samples, dtype=np.float32).reshape(-1), -1.0, 1.0)
    pcm = np.round(clipped * 32767.0).astype(np.int16)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())
    return wav_path


def is_sherpa_onnx_available() -> bool:
    """Return True if sherpa_onnx speech denoiser bindings load cleanly."""
    try:
        sherpa_onnx = importlib.import_module("sherpa_onnx")
        return (
            hasattr(sherpa_onnx, "OfflineSpeechDenoiser")
            and hasattr(sherpa_onnx, "OfflineSpeechDenoiserConfig")
            and hasattr(sherpa_onnx, "OfflineSpeechDenoiserModelConfig")
        )
    except Exception:
        return False


def resolve_onnx_model_spec(onnx_model: str = "dpdfnet2-48k") -> tuple[str, Path]:
    """Resolve model alias or custom .onnx path to (backend_kind, model_path)."""
    raw = (onnx_model or "dpdfnet2-48k").strip()
    norm = raw.lower()
    if norm in {"", "auto", "dpdfnet2-48k"}:
        if supports_dpdfnet():
            return "dpdfnet2-48k", MODELS_DIR / ONNX_MODEL_REGISTRY["dpdfnet2-48k"].filename
        return "gtcrn", MODELS_DIR / ONNX_MODEL_REGISTRY["gtcrn"].filename
    if norm == "gtcrn":
        return "gtcrn", MODELS_DIR / ONNX_MODEL_REGISTRY["gtcrn"].filename

    custom_path = Path(raw).expanduser()
    if "gtcrn" in custom_path.name.lower() or not supports_dpdfnet():
        return "gtcrn", custom_path
    return "dpdfnet2-48k", custom_path


def is_onnx_denoiser_ready(onnx_model: str = "dpdfnet2-48k") -> bool:
    """Return True when sherpa_onnx is importable and the resolved ONNX weights exist."""
    if not is_sherpa_onnx_available():
        return False
    _, model_path = resolve_onnx_model_spec(onnx_model)
    return model_path.is_file()


def align_and_blend_wet_dry(
    dry: np.ndarray,
    wet: np.ndarray,
    *,
    denoise_mix: float = 0.88,
) -> np.ndarray:
    """Align wet denoiser samples to exact dry sample count and compute wet/dry blend."""
    if not (0.0 <= denoise_mix <= 1.0):
        raise ValueError(f"denoise_mix must be in [0.0, 1.0], got {denoise_mix}")
    dry_f32 = np.asarray(dry, dtype=np.float32).reshape(-1)
    target_len = dry_f32.size
    if target_len == 0:
        return np.zeros(0, dtype=np.float32)

    wet_f32 = np.asarray(wet, dtype=np.float32).reshape(-1)
    if wet_f32.size < target_len:
        wet_aligned = np.pad(wet_f32, (0, target_len - wet_f32.size), mode="constant")
    elif wet_f32.size > target_len:
        wet_aligned = wet_f32[:target_len]
    else:
        wet_aligned = wet_f32

    blended = (denoise_mix * wet_aligned) + ((1.0 - denoise_mix) * dry_f32)
    return np.clip(blended, -1.0, 1.0).astype(np.float32)


def _create_sherpa_denoiser(model_kind: str, model_path: Path, *, num_threads: int = 4):
    sherpa_onnx = importlib.import_module("sherpa_onnx")
    if model_kind == "dpdfnet2-48k":
        model_cfg = sherpa_onnx.OfflineSpeechDenoiserModelConfig(
            dpdfnet=sherpa_onnx.OfflineSpeechDenoiserDpdfNetModelConfig(
                model=str(model_path),
                attenuation_limit_db=0.0,
            ),
            num_threads=num_threads,
            debug=False,
            provider="cpu",
        )
    elif model_kind == "gtcrn":
        model_cfg = sherpa_onnx.OfflineSpeechDenoiserModelConfig(
            gtcrn=sherpa_onnx.OfflineSpeechDenoiserGtcrnModelConfig(
                model=str(model_path),
            ),
            num_threads=num_threads,
            debug=False,
            provider="cpu",
        )
    else:
        raise ValueError(f"Unsupported ONNX model kind: {model_kind}")

    cfg = sherpa_onnx.OfflineSpeechDenoiserConfig(model=model_cfg)
    if not cfg.validate():
        raise RuntimeError(f"Invalid sherpa-onnx OfflineSpeechDenoiserConfig for {model_path}")
    return sherpa_onnx.OfflineSpeechDenoiser(cfg)


def _run_onnx_denoise(
    in_wav: Path,
    out_wav: Path,
    *,
    denoise_mix: float = 0.88,
    onnx_model: str = "dpdfnet2-48k",
    num_threads: int = 4,
) -> str:
    model_kind, model_path = resolve_onnx_model_spec(onnx_model)
    if not model_path.is_file():
        raise RuntimeError(
            f"ONNX speech enhancement weights missing at {model_path}. "
            "Run 'python pipeline/download_models.py' to download them."
        )

    dry, dry_sr = read_pcm16_mono_wav(in_wav)
    backend_name = f"sherpa-onnx-{model_kind}"
    if dry.size == 0:
        write_pcm16_mono_wav(out_wav, dry, sample_rate=dry_sr)
        return backend_name

    denoiser = _create_sherpa_denoiser(model_kind, model_path, num_threads=num_threads)
    model_sr = int(denoiser.sample_rate)

    if model_sr == dry_sr:
        denoised = denoiser.run(dry, dry_sr)
        wet = np.asarray(denoised.samples, dtype=np.float32)
    else:
        tmp_in = out_wav.with_name(f"_tmp_onnx_in_{model_sr}.wav")
        tmp_wet = out_wav.with_name(f"_tmp_onnx_wet_{model_sr}.wav")
        tmp_restored = out_wav.with_name(f"_tmp_onnx_restored_{dry_sr}.wav")
        try:
            extract_mono_wav(in_wav, tmp_in, sample_rate=model_sr)
            resampled_dry, _ = read_pcm16_mono_wav(tmp_in)
            denoised = denoiser.run(resampled_dry, model_sr)
            write_pcm16_mono_wav(tmp_wet, np.asarray(denoised.samples, dtype=np.float32), sample_rate=model_sr)
            extract_mono_wav(tmp_wet, tmp_restored, sample_rate=dry_sr)
            wet, _ = read_pcm16_mono_wav(tmp_restored)
        finally:
            tmp_in.unlink(missing_ok=True)
            tmp_wet.unlink(missing_ok=True)
            tmp_restored.unlink(missing_ok=True)

    blended = align_and_blend_wet_dry(dry, wet, denoise_mix=denoise_mix)
    write_pcm16_mono_wav(out_wav, blended, sample_rate=dry_sr)
    return backend_name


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


def apply_denoise(
    in_wav: Path,
    out_wav: Path,
    mode: str = "auto",
    *,
    denoise_mix: float = 0.88,
    onnx_model: str = "dpdfnet2-48k",
) -> str:
    """Apply pure-ONNX neural enhancement, legacy DeepFilterNet3, or FFmpeg denoise."""
    if not (0.0 <= denoise_mix <= 1.0):
        raise ValueError(f"denoise_mix must be in [0.0, 1.0], got {denoise_mix}")

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    normalized_mode = mode.lower().strip()

    if normalized_mode == "off":
        shutil.copy2(in_wav, out_wav)
        return "off"

    if normalized_mode == "onnx":
        if not is_sherpa_onnx_available():
            raise RuntimeError(
                "Denoise mode 'onnx' requested, but sherpa-onnx is not installed in this environment."
            )
        return _run_onnx_denoise(
            in_wav,
            out_wav,
            denoise_mix=denoise_mix,
            onnx_model=onnx_model,
        )

    if normalized_mode == "deepfilter":
        if is_deepfilter_available():
            _run_deepfilter(in_wav, out_wav)
            return "deepfilter3"
        if is_onnx_denoiser_ready(onnx_model):
            return _run_onnx_denoise(
                in_wav,
                out_wav,
                denoise_mix=denoise_mix,
                onnx_model=onnx_model,
            )
        raise RuntimeError(
            "Denoise mode 'deepfilter' requested, but neither DeepFilterNet3 nor ONNX weights are available. "
            "Run 'python pipeline/download_models.py' or use '--denoise auto'."
        )

    if normalized_mode == "auto":
        if is_sherpa_onnx_available():
            _, model_path = resolve_onnx_model_spec(onnx_model)
            if model_path.is_file():
                try:
                    return _run_onnx_denoise(
                        in_wav,
                        out_wav,
                        denoise_mix=denoise_mix,
                        onnx_model=onnx_model,
                    )
                except Exception as exc:
                    msg = f"ONNX speech enhancement failed ({exc}); falling back to ffmpeg-afftdn."
                    logger.warning(msg)
                    print(f"[audio_dsp] {msg}", file=sys.stderr)
            else:
                msg = (
                    f"ONNX weights missing at {model_path}. Run pipeline/download_models.py "
                    "to enable neural denoising; falling back to ffmpeg-afftdn."
                )
                logger.info(msg)
                print(f"[audio_dsp] {msg}", file=sys.stderr)

        if is_deepfilter_available():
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
    denoise_mix: float = 0.88,
    onnx_model: str = "dpdfnet2-48k",
    target_lufs: float = -14.0,
    work_dir: Optional[Path] = None,
) -> AudioMasterStats:
    """Run denoise, anti-pump expander, EQ/comp/de-ess/limiter, and two-pass EBU R128 mastering."""
    tmp_dir = work_dir or out_clean_voice_wav.parent
    tmp_dir.mkdir(parents=True, exist_ok=True)
    out_clean_voice_wav.parent.mkdir(parents=True, exist_ok=True)

    denoised_wav = tmp_dir / "_tmp_denoised.wav"
    pre_master_wav = tmp_dir / "_tmp_pre_master.wav"

    raw_stats = measure_loudness(raw_wav, target_lufs=target_lufs)
    pre_lufs = _safe_float(raw_stats.get("input_i"), -70.0)

    t0 = time.perf_counter()
    denoise_engine = apply_denoise(
        raw_wav,
        denoised_wav,
        mode=denoise_mode,
        denoise_mix=denoise_mix,
        onnx_model=onnx_model,
    )
    denoise_elapsed_sec = round(time.perf_counter() - t0, 3)
    logger.info("Denoise complete: engine=%s elapsed=%.3fs", denoise_engine, denoise_elapsed_sec)
    print(f"[audio_dsp] denoise={denoise_engine} elapsed={denoise_elapsed_sec:.3f}s", file=sys.stderr)

    # Broadcast voice chain: rumble highpass, gentle anti-pump expander, mud cut, clarity boost, de-ess, comp, limiter
    voice_chain = (
        "highpass=f=80,"
        "agate=threshold=0.014:ratio=2.2:range=0.25:attack=12:release=180:knee=3.5,"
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
        denoise_elapsed_sec=denoise_elapsed_sec,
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

    for _ in range(2):
        if abs(measured_i - target_lufs) <= tolerance_lu:
            break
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
