"""Pure-ONNX computer vision engine: 10Hz UltraFace tracking + RVM alpha matting -> VP9 WebM."""

from __future__ import annotations

import argparse
import json
import logging
import math
import os
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterator, Optional

import numpy as np

try:
    from .audio_dsp import MediaProbeResult, probe_media, run_ffmpeg, run_ffprobe
    from .download_models import MODELS_DIR, ONNX_MODEL_REGISTRY
    from .telemetry import _resolve_asset_path
except ImportError:
    from audio_dsp import MediaProbeResult, probe_media, run_ffmpeg, run_ffprobe
    from download_models import MODELS_DIR, ONNX_MODEL_REGISTRY
    from telemetry import _resolve_asset_path

logger = logging.getLogger(__name__)

VISION_SCHEMA_VERSION = "1.0.0"
ULTRAFACE_W = 320
ULTRAFACE_H = 240


@dataclass(frozen=True)
class FaceDetectionResult:
    samples_10hz: list[Optional[dict[str, float]]]
    sample_fps: float
    detected_count: int
    total_samples: int


@dataclass(frozen=True)
class AlphaVerificationResult:
    width: int
    height: int
    transparent_pct: float
    opaque_pct: float
    semi_pct: float
    min_alpha: int
    max_alpha: int
    passed: bool


@dataclass(frozen=True)
class VisionExtractionResult:
    elapsed_sec: float
    face_track_elapsed_sec: float
    matting_elapsed_sec: float
    total_frames: int
    fps: int
    work_width: int
    work_height: int
    downsample_ratio: float
    face_detected_samples: int
    face_total_samples: int
    face_detection_coverage_pct: float
    fg_alpha_path: Path
    fg_alpha_size_bytes: int
    vision_telemetry_path: Path
    alpha_verification: AlphaVerificationResult
    preview_path: Optional[Path] = None


def _detect_public_root(repo_root: Path) -> Optional[Path]:
    engine_public = repo_root / "motion-engine" / "public"
    if engine_public.is_dir():
        return engine_public
    root_public = repo_root / "public"
    if root_public.is_dir():
        return root_public
    return None


def _create_cpu_ort_session(model_path: Path, *, intra_threads: int = 4) -> Any:
    if not model_path.is_file():
        raise RuntimeError(
            f"ONNX vision model missing at {model_path}. "
            "Run 'python pipeline/download_models.py --group vision' to download weights."
        )
    import onnxruntime as ort

    sess_opts = ort.SessionOptions()
    sess_opts.log_severity_level = 3
    sess_opts.intra_op_num_threads = max(1, min(intra_threads, os.cpu_count() or 4))
    return ort.InferenceSession(
        str(model_path),
        sess_options=sess_opts,
        providers=["CPUExecutionProvider"],
    )


def compute_working_dimensions(src_w: int, src_h: int, max_side: int = 720) -> tuple[int, int]:
    """Scale resolution proportionally down to <= max_side with even width/height."""
    if src_w < 2 or src_h < 2:
        raise ValueError(f"Invalid video dimensions: {src_w}x{src_h}")
    if max_side < 64:
        raise ValueError(f"max_side must be >= 64, got {max_side}")
    longest = max(src_w, src_h)
    if longest > max_side:
        scale = max_side / float(longest)
        work_w = max(2, int(round((src_w * scale) / 2.0)) * 2)
        work_h = max(2, int(round((src_h * scale) / 2.0)) * 2)
        return work_w, work_h
    return max(2, (src_w // 2) * 2), max(2, (src_h // 2) * 2)


def _clamp_bbox(bbox: dict[str, float]) -> dict[str, float]:
    x = max(0.0, min(1.0, float(bbox["x"])))
    y = max(0.0, min(1.0, float(bbox["y"])))
    w = max(0.0, min(1.0 - x, float(bbox["width"])))
    h = max(0.0, min(1.0 - y, float(bbox["height"])))
    return {"x": x, "y": y, "width": w, "height": h}


def _round_bbox(bbox: dict[str, float], ndigits: int = 4) -> dict[str, float]:
    clamped = _clamp_bbox(bbox)
    return {
        "x": round(clamped["x"], ndigits),
        "y": round(clamped["y"], ndigits),
        "width": round(clamped["width"], ndigits),
        "height": round(clamped["height"], ndigits),
    }


def nms_boxes(boxes: np.ndarray, scores: np.ndarray, iou_threshold: float = 0.30) -> list[int]:
    """Pure-NumPy Non-Maximum Suppression on [N, 4] (x1, y1, x2, y2) normalized boxes."""
    if boxes.size == 0 or scores.size == 0:
        return []
    x1 = boxes[:, 0]
    y1 = boxes[:, 1]
    x2 = boxes[:, 2]
    y2 = boxes[:, 3]
    areas = np.maximum(0.0, x2 - x1) * np.maximum(0.0, y2 - y1)
    order = np.argsort(scores)[::-1]
    keep: list[int] = []

    while order.size > 0:
        i = int(order[0])
        keep.append(i)
        if order.size == 1:
            break
        rest = order[1:]
        xx1 = np.maximum(x1[i], x1[rest])
        yy1 = np.maximum(y1[i], y1[rest])
        xx2 = np.minimum(x2[i], x2[rest])
        yy2 = np.minimum(y2[i], y2[rest])
        inter = np.maximum(0.0, xx2 - xx1) * np.maximum(0.0, yy2 - yy1)
        union = areas[i] + areas[rest] - inter
        iou = np.where(union > 1e-8, inter / union, 0.0)
        order = rest[iou <= iou_threshold]
    return keep


def select_primary_face(
    boxes: np.ndarray,
    face_scores: np.ndarray,
    *,
    score_threshold: float = 0.70,
    iou_threshold: float = 0.30,
) -> Optional[dict[str, float]]:
    """Select the primary speaker face weighted by area and center proximity after NMS."""
    mask = face_scores >= score_threshold
    if not np.any(mask):
        return None
    filt_boxes = boxes[mask]
    filt_scores = face_scores[mask]
    kept = nms_boxes(filt_boxes, filt_scores, iou_threshold=iou_threshold)

    best_bbox: Optional[dict[str, float]] = None
    best_weight = -1.0
    for idx in kept:
        x1, y1, x2, y2 = (float(v) for v in filt_boxes[idx])
        x1 = max(0.0, min(1.0, x1))
        y1 = max(0.0, min(1.0, y1))
        x2 = max(0.0, min(1.0, x2))
        y2 = max(0.0, min(1.0, y2))
        bw = x2 - x1
        bh = y2 - y1
        area = bw * bh
        if bw <= 0.01 or bh <= 0.01 or area < 1e-4:
            continue
        cx = 0.5 * (x1 + x2)
        cy = 0.5 * (y1 + y2)
        center_dist = math.hypot(cx - 0.5, cy - 0.45)
        center_prox = max(0.25, 1.0 - 0.5 * center_dist)
        weight = area * center_prox
        if weight > best_weight:
            best_weight = weight
            best_bbox = {"x": x1, "y": y1, "width": bw, "height": bh}
    return best_bbox


def smooth_and_upsample_face_tracks(
    raw_samples: list[Optional[dict[str, float]]],
    *,
    total_frames: int,
    sample_fps: float = 10.0,
    target_fps: float = 30.0,
    ema_alpha: float = 0.25,
    deadzone: float = 0.008,
    fallback_bbox: Optional[dict[str, float]] = None,
) -> list[Optional[dict[str, float]]]:
    """Apply deadzone + EMA smoothing with hold-on-miss, then linearly upsample to target_fps."""
    if total_frames <= 0:
        return []
    if not raw_samples:
        if fallback_bbox is not None:
            fb = _round_bbox(fallback_bbox)
            return [dict(fb) for _ in range(total_frames)]
        return [None] * total_frames

    first_valid = next((b for b in raw_samples if b is not None), fallback_bbox)
    smoothed: Optional[dict[str, float]] = _clamp_bbox(first_valid) if first_valid is not None else None
    smoothed_10hz: list[Optional[dict[str, float]]] = []

    for raw in raw_samples:
        if raw is None:
            smoothed_10hz.append(dict(smoothed) if smoothed is not None else None)
            continue
        norm_raw = _clamp_bbox(raw)
        if smoothed is None:
            smoothed = norm_raw
        else:
            max_delta = max(
                abs(norm_raw[k] - smoothed[k])
                for k in ("x", "y", "width", "height")
            )
            if max_delta >= deadzone:
                smoothed = _clamp_bbox(
                    {
                        k: ema_alpha * norm_raw[k] + (1.0 - ema_alpha) * smoothed[k]
                        for k in ("x", "y", "width", "height")
                    }
                )
        smoothed_10hz.append(dict(smoothed))

    if all(item is None for item in smoothed_10hz):
        return [None] * total_frames

    max_sample_idx = len(smoothed_10hz) - 1
    upsampled: list[Optional[dict[str, float]]] = []
    for f in range(total_frames):
        u = min(float(max_sample_idx), max(0.0, (f / float(target_fps)) * float(sample_fps)))
        i0 = int(math.floor(u))
        i1 = min(i0 + 1, max_sample_idx)
        frac = u - i0
        b0 = smoothed_10hz[i0]
        b1 = smoothed_10hz[i1]
        if b0 is None and b1 is None:
            upsampled.append(None)
        elif b0 is None:
            upsampled.append(_round_bbox(b1))  # type: ignore[arg-type]
        elif b1 is None or frac <= 1e-6 or i0 == i1:
            upsampled.append(_round_bbox(b0))
        else:
            interp = {
                k: b0[k] * (1.0 - frac) + b1[k] * frac
                for k in ("x", "y", "width", "height")
            }
            upsampled.append(_round_bbox(interp))
    return upsampled


def _read_exact_frame(pipe: Any, num_bytes: int) -> Optional[bytes]:
    buf = pipe.read(num_bytes)
    if not buf:
        return None
    while len(buf) < num_bytes:
        more = pipe.read(num_bytes - len(buf))
        if not more:
            return None
        buf += more
    return buf


def _iter_ffmpeg_rgb_frames(
    video_path: Path,
    *,
    width: int,
    height: int,
    vf: str,
) -> Iterator[bytes]:
    """Stream RGB24 frames sequentially from FFmpeg stdout in O(1) memory."""
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-nostdin",
        "-loglevel",
        "error",
        "-i",
        str(video_path),
        "-vf",
        vf,
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-",
    ]
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    frame_bytes = width * height * 3
    try:
        assert proc.stdout is not None
        while True:
            chunk = _read_exact_frame(proc.stdout, frame_bytes)
            if chunk is None:
                break
            yield chunk
        stderr_data = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"FFmpeg decode failed ({ret}): {stderr_data.strip()[-1200:]}")
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()


def extract_face_tracks(
    video_path: Path,
    *,
    sample_fps: float = 10.0,
    model_path: Optional[Path] = None,
    score_threshold: float = 0.70,
    iou_threshold: float = 0.30,
) -> FaceDetectionResult:
    """Run 10Hz UltraFace RFB-320 face tracking via FFmpeg pipe in O(1) RAM."""
    resolved_model = model_path or (MODELS_DIR / ONNX_MODEL_REGISTRY["ultraface-rfb-320"].filename)
    session = _create_cpu_ort_session(resolved_model, intra_threads=4)
    input_name = session.get_inputs()[0].name
    output_names = [o.name for o in session.get_outputs()]
    if len(output_names) < 2:
        raise RuntimeError(f"Unexpected UltraFace outputs: {output_names}")

    # Inspect exact output tensor positions dynamically (scores [1,N,2], boxes [1,N,4])
    scores_out_idx = next(
        (idx for idx, o in enumerate(session.get_outputs()) if len(o.shape) == 3 and o.shape[-1] == 2),
        0,
    )
    boxes_out_idx = next(
        (idx for idx, o in enumerate(session.get_outputs()) if len(o.shape) == 3 and o.shape[-1] == 4),
        1,
    )

    samples: list[Optional[dict[str, float]]] = []
    detected_count = 0
    vf = f"fps={sample_fps},scale={ULTRAFACE_W}:{ULTRAFACE_H}:flags=bilinear"
    for frame_buf in _iter_ffmpeg_rgb_frames(
        video_path,
        width=ULTRAFACE_W,
        height=ULTRAFACE_H,
        vf=vf,
    ):
        rgb = np.frombuffer(frame_buf, dtype=np.uint8).reshape((ULTRAFACE_H, ULTRAFACE_W, 3))
        inp = ((rgb.astype(np.float32) - 127.0) / 128.0).transpose(2, 0, 1)[np.newaxis, ...]
        outputs = session.run(output_names, {input_name: np.ascontiguousarray(inp)})
        scores = outputs[scores_out_idx][0, :, 1]
        boxes = outputs[boxes_out_idx][0]
        face = select_primary_face(
            boxes,
            scores,
            score_threshold=score_threshold,
            iou_threshold=iou_threshold,
        )
        if face is not None:
            detected_count += 1
        samples.append(face)

    return FaceDetectionResult(
        samples_10hz=samples,
        sample_fps=sample_fps,
        detected_count=detected_count,
        total_samples=len(samples),
    )


def encode_rgba_frames_to_vp9_alpha(
    rgba_frames: Iterator[np.ndarray],
    out_webm: Path,
    *,
    width: int,
    height: int,
    fps: int,
) -> int:
    """Pipe straight RGBA uint8 frames sequentially into FFmpeg libvpx-vp9 yuva420p WebM."""
    out_webm.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = out_webm.with_name(f"{out_webm.stem}.tmp{out_webm.suffix}")
    cmd = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-nostdin",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        f"{width}x{height}",
        "-r",
        str(fps),
        "-i",
        "-",
        "-c:v",
        "libvpx-vp9",
        "-pix_fmt",
        "yuva420p",
        "-auto-alt-ref",
        "0",
        "-crf",
        "24",
        "-b:v",
        "0",
        "-deadline",
        "good",
        "-cpu-used",
        "4",
        "-row-mt",
        "1",
        "-an",
        str(tmp_out),
    ]
    proc = subprocess.Popen(
        cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    frame_count = 0
    try:
        assert proc.stdin is not None
        for rgba in rgba_frames:
            if rgba.shape != (height, width, 4) or rgba.dtype != np.uint8:
                raise ValueError(
                    f"Expected RGBA frame ({height}, {width}, 4) uint8, got {rgba.shape} {rgba.dtype}"
                )
            proc.stdin.write(np.ascontiguousarray(rgba).tobytes())
            frame_count += 1
        proc.stdin.close()
        stderr_data = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"VP9 alpha encode failed ({ret}): {stderr_data.strip()[-1400:]}")
        if frame_count <= 0 or not tmp_out.is_file() or tmp_out.stat().st_size == 0:
            raise RuntimeError("VP9 alpha encode produced 0 frames or empty output.")
        tmp_out.replace(out_webm)
        return frame_count
    except Exception:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
        tmp_out.unlink(missing_ok=True)
        raise


def verify_vp9_alpha(webm_path: Path) -> AlphaVerificationResult:
    """Decode 1 frame via libvpx-vp9 explicitly to confirm alpha survived encoding."""
    if not webm_path.is_file():
        raise FileNotFoundError(f"VP9 alpha video not found: {webm_path}")

    probe = run_ffprobe(
        [
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-of",
            "json",
            str(webm_path),
        ]
    )
    streams = json.loads(probe.stdout).get("streams", [])
    if not streams:
        raise RuntimeError(f"No video stream found in {webm_path}")
    width = int(streams[0]["width"])
    height = int(streams[0]["height"])

    # CRITICAL: -c:v libvpx-vp9 MUST precede -i, otherwise FFmpeg native vp9 decoder strips alpha!
    proc = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostdin",
            "-loglevel",
            "error",
            "-c:v",
            "libvpx-vp9",
            "-i",
            str(webm_path),
            "-vframes",
            "1",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgba",
            "-",
        ],
        check=False,
        capture_output=True,
    )
    expected_bytes = width * height * 4
    if proc.returncode != 0 or len(proc.stdout) < expected_bytes:
        err = proc.stderr.decode("utf-8", errors="replace").strip()[-1000:]
        raise RuntimeError(
            f"Failed to verify alpha in {webm_path} (rc={proc.returncode}, "
            f"bytes={len(proc.stdout)}/{expected_bytes}): {err}"
        )

    rgba = np.frombuffer(proc.stdout[:expected_bytes], dtype=np.uint8).reshape((height, width, 4))
    alpha = rgba[:, :, 3]
    total_px = float(alpha.size)
    transparent_count = int(np.sum(alpha < 20))
    opaque_count = int(np.sum(alpha > 235))
    semi_count = int(alpha.size - transparent_count - opaque_count)
    passed = transparent_count > 0 and opaque_count > 0

    result = AlphaVerificationResult(
        width=width,
        height=height,
        transparent_pct=round((transparent_count / total_px) * 100.0, 2),
        opaque_pct=round((opaque_count / total_px) * 100.0, 2),
        semi_pct=round((semi_count / total_px) * 100.0, 2),
        min_alpha=int(np.min(alpha)),
        max_alpha=int(np.max(alpha)),
        passed=passed,
    )
    if not passed:
        raise RuntimeError(
            f"VP9 alpha check failed on {webm_path}: missing transparent or opaque pixels "
            f"(transparent={result.transparent_pct}%, opaque={result.opaque_pct}%, "
            f"range=[{result.min_alpha}, {result.max_alpha}])."
        )
    return result


def refine_alpha_and_despill_rgba(
    src_rgb_f32: np.ndarray,
    fgr_rgb_f32: np.ndarray,
    pha_f32: np.ndarray,
    out_rgba: Optional[np.ndarray] = None,
) -> tuple[np.ndarray, np.ndarray]:
    """Apply 1px 3x3 matte choke, tight alpha ramp, and semi-transparent boundary despill."""
    h, w = pha_f32.shape
    padded = np.pad(pha_f32, 1, mode="edge")
    neighbors = [padded[dy : dy + h, dx : dx + w] for dy in range(3) for dx in range(3)]
    eroded = np.minimum.reduce(neighbors)
    pha_choked = 0.55 * pha_f32 + 0.45 * eroded

    # Tighten background suppression (< 0.12 -> 0.0 transparent) and smooth gamma ramp
    pha_clean = np.power(np.clip((pha_choked - 0.12) / 0.78, 0.0, 1.0), 1.15).astype(np.float32)

    # Preserve crisp interior skin/fabric while using RVM decontaminated fgr on semi-transparent edges
    interior_w = np.clip((pha_clean - 0.70) / 0.25, 0.0, 1.0)[..., np.newaxis]
    rgb = interior_w * src_rgb_f32 + (1.0 - interior_w) * fgr_rgb_f32

    # Despill warm/pinkish wall color on semi-transparent boundary pixels (0.0 < pha < 0.75)
    boundary_mask = (pha_clean > 0.0) & (pha_clean < 0.75)
    if np.any(boundary_mask):
        edge_t = np.where(
            boundary_mask,
            np.clip((0.75 - pha_clean) / 0.75, 0.0, 1.0),
            0.0,
        )[..., np.newaxis].astype(np.float32)
        luma = (
            0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
        )[..., np.newaxis]
        despill_w = 0.55 * edge_t
        rgb = rgb * (1.0 - despill_w) + luma * despill_w
        rgb = rgb * (1.0 - 0.14 * edge_t)

    rgba = out_rgba if out_rgba is not None else np.empty((h, w, 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(rgb * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8)
    rgba[..., 3] = np.clip(pha_clean * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8)
    return rgba, pha_clean


def extract_foreground_alpha(
    video_path: Path,
    out_webm: Path,
    *,
    fps: int = 30,
    max_side: int = 720,
    downsample_ratio: Optional[float] = None,
    model_path: Optional[Path] = None,
    probe: Optional[MediaProbeResult] = None,
) -> tuple[int, int, int, float, Optional[dict[str, float]]]:
    """Run recurrent RVM MobileNetV3 ONNX matting sequentially and encode VP9 yuva420p."""
    media = probe or probe_media(video_path)
    if not media.has_video or not media.width or not media.height:
        raise RuntimeError(f"Input has no video stream for foreground matting: {video_path}")

    work_w, work_h = compute_working_dimensions(media.width, media.height, max_side=max_side)
    ratio = (
        float(downsample_ratio)
        if downsample_ratio is not None
        else (0.375 if max(work_w, work_h) <= 900 else 0.25)
    )
    resolved_model = model_path or (MODELS_DIR / ONNX_MODEL_REGISTRY["rvm-mobilenetv3"].filename)
    session = _create_cpu_ort_session(resolved_model, intra_threads=4)

    r1 = np.zeros((1, 1, 1, 1), dtype=np.float32)
    r2 = np.zeros((1, 1, 1, 1), dtype=np.float32)
    r3 = np.zeros((1, 1, 1, 1), dtype=np.float32)
    r4 = np.zeros((1, 1, 1, 1), dtype=np.float32)
    ds_ratio_arr = np.array([ratio], dtype=np.float32)
    rgba_buf = np.empty((work_h, work_w, 4), dtype=np.uint8)

    fg_y_mins: list[float] = []
    fg_y_maxs: list[float] = []
    fg_x_mins: list[float] = []
    fg_x_maxs: list[float] = []

    vf = f"fps={fps},scale={work_w}:{work_h}:flags=bicubic"

    def _frame_generator() -> Iterator[np.ndarray]:
        nonlocal r1, r2, r3, r4
        frame_idx = 0
        for chunk in _iter_ffmpeg_rgb_frames(video_path, width=work_w, height=work_h, vf=vf):
            src = (
                np.frombuffer(chunk, dtype=np.uint8)
                .reshape((work_h, work_w, 3))
                .astype(np.float32)
                * (1.0 / 255.0)
            )
            src_nchw = np.ascontiguousarray(src.transpose(2, 0, 1)[np.newaxis, ...])
            fgr_nchw, pha_nchw, r1, r2, r3, r4 = session.run(
                ["fgr", "pha", "r1o", "r2o", "r3o", "r4o"],
                {
                    "src": src_nchw,
                    "r1i": r1,
                    "r2i": r2,
                    "r3i": r3,
                    "r4i": r4,
                    "downsample_ratio": ds_ratio_arr,
                },
            )
            pha = pha_nchw[0, 0]
            fgr = np.transpose(fgr_nchw[0], (1, 2, 0))

            _, pha_clean = refine_alpha_and_despill_rgba(src, fgr, pha, out_rgba=rgba_buf)

            # Sample coarse foreground bbox every 5th frame for head-fallback if face detector drops all frames
            if frame_idx % 5 == 0:
                sub = pha_clean[::4, ::4] > 0.5
                ys, xs = np.where(sub)
                if ys.size >= 8:
                    sh, sw = sub.shape
                    fg_x_mins.append(float(np.min(xs)) / float(sw))
                    fg_x_maxs.append(float(np.max(xs) + 1) / float(sw))
                    fg_y_mins.append(float(np.min(ys)) / float(sh))
                    fg_y_maxs.append(float(np.max(ys) + 1) / float(sh))

            frame_idx += 1
            yield rgba_buf

    total_frames = encode_rgba_frames_to_vp9_alpha(
        _frame_generator(),
        out_webm,
        width=work_w,
        height=work_h,
        fps=fps,
    )

    fallback_head_bbox: Optional[dict[str, float]] = None
    if fg_y_mins:
        x1 = float(np.median(fg_x_mins))
        x2 = float(np.median(fg_x_maxs))
        y1 = float(np.median(fg_y_mins))
        y2 = float(np.median(fg_y_maxs))
        fg_w = max(0.05, x2 - x1)
        fg_h = max(0.05, y2 - y1)
        head_w = max(0.18, min(fg_w * 0.65, 0.55))
        head_x = x1 + 0.5 * (fg_w - head_w)
        fallback_head_bbox = _round_bbox(
            {
                "x": head_x,
                "y": y1,
                "width": head_w,
                "height": max(0.12, fg_h * 0.40),
            }
        )

    return total_frames, work_w, work_h, ratio, fallback_head_bbox


def render_depth_preview_jpg(
    video_path: Path,
    fg_alpha_webm: Path,
    preview_out: Path,
    *,
    fps: int,
    total_frames: int,
    face_frames: list[Optional[dict[str, float]]],
) -> Path:
    """Render a midpoint 3-panel JPG preview: Original | Bokeh Cutout | Face Track Box."""
    probe = probe_media(video_path)
    mid_sec = max(0.0, (probe.duration_ms / 1000.0) * 0.5)
    mid_frame = min(max(0, total_frames - 1), int(round(mid_sec * fps)))
    bbox = face_frames[mid_frame] if mid_frame < len(face_frames) else None

    preview_out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="vision_preview_") as tmp_str:
        tmp_dir = Path(tmp_str)
        orig_png = tmp_dir / "orig.png"
        fg_png = tmp_dir / "fg.png"

        run_ffmpeg(
            [
                "-y",
                "-ss",
                f"{mid_sec:.3f}",
                "-i",
                str(video_path),
                "-frames:v",
                "1",
                str(orig_png),
            ]
        )
        run_ffmpeg(
            [
                "-y",
                "-c:v",
                "libvpx-vp9",
                "-ss",
                f"{mid_sec:.3f}",
                "-i",
                str(fg_alpha_webm),
                "-frames:v",
                "1",
                "-pix_fmt",
                "rgba",
                str(fg_png),
            ]
        )

        # Match panel heights cleanly at 720p while keeping aspect ratio
        box_filter = "null"
        if bbox is not None:
            bx = f"iw*{bbox['x']:.4f}"
            by = f"ih*{bbox['y']:.4f}"
            bw = f"iw*{bbox['width']:.4f}"
            bh = f"ih*{bbox['height']:.4f}"
            box_filter = f"drawbox=x={bx}:y={by}:w={bw}:h={bh}:color=#00F0FF@0.95:t=4"

        fg_probe = probe_media(fg_alpha_webm)
        fw = fg_probe.width or 480
        fh = fg_probe.height or 854
        graph = (
            f"[0:v]scale={fw}:{fh}:flags=lanczos,split=3[orig_a][bg_raw][track_raw];"
            f"[bg_raw]boxblur=8:2,eq=brightness=-0.12:saturation=0.75[bg_dark];"
            f"[1:v]scale={fw}:{fh}[fg_rgba];"
            f"[bg_dark][fg_rgba]overlay=0:0:format=auto[bokeh_cutout];"
            f"[track_raw]{box_filter}[tracked];"
            f"[orig_a][bokeh_cutout][tracked]hstack=inputs=3[outv]"
        )
        run_ffmpeg(
            [
                "-y",
                "-i",
                str(orig_png),
                "-i",
                str(fg_png),
                "-filter_complex",
                graph,
                "-map",
                "[outv]",
                "-frames:v",
                "1",
                "-q:v",
                "2",
                str(preview_out),
            ]
        )
    return preview_out


def build_vision_telemetry_payload(
    *,
    fps: int,
    fg_alpha_ref: str,
    face_frames: list[Optional[dict[str, float]]],
) -> dict[str, Any]:
    return {
        "schemaVersion": VISION_SCHEMA_VERSION,
        "fps": fps,
        "alphaMaskVideoPath": fg_alpha_ref,
        "foregroundAlphaVideoPath": fg_alpha_ref,
        "frames": [
            {
                "frame": idx,
                "faceBBox": face,
            }
            for idx, face in enumerate(face_frames)
        ],
    }


def run_vision_pipeline(
    *,
    input_path: Path,
    out_dir: Path,
    fps: int = 30,
    max_side: int = 720,
    downsample_ratio: Optional[float] = None,
    preview_out: Optional[Path] = None,
    public_root: Optional[Path] = None,
) -> VisionExtractionResult:
    """Run full Phase 3 pure-ONNX vision pipeline and emit fg_alpha.webm + vision_telemetry.json."""
    if fps <= 0:
        raise ValueError(f"--fps must be positive, got {fps}")

    t_start = time.perf_counter()
    resolved_input = input_path.resolve()
    resolved_out = out_dir.resolve()
    resolved_out.mkdir(parents=True, exist_ok=True)
    probe = probe_media(resolved_input)

    if public_root is None:
        repo_root = Path(__file__).resolve().parent.parent
        public_root = _detect_public_root(repo_root)

    fg_alpha_path = resolved_out / "fg_alpha.webm"
    telemetry_path = resolved_out / "vision_telemetry.json"

    t_face0 = time.perf_counter()
    face_result = extract_face_tracks(resolved_input, sample_fps=10.0)
    face_elapsed = time.perf_counter() - t_face0

    t_mat0 = time.perf_counter()
    total_frames, work_w, work_h, used_ratio, fallback_head_bbox = extract_foreground_alpha(
        resolved_input,
        fg_alpha_path,
        fps=fps,
        max_side=max_side,
        downsample_ratio=downsample_ratio,
        probe=probe,
    )
    mat_elapsed = time.perf_counter() - t_mat0

    alpha_verif = verify_vp9_alpha(fg_alpha_path)

    face_frames = smooth_and_upsample_face_tracks(
        face_result.samples_10hz,
        total_frames=total_frames,
        sample_fps=face_result.sample_fps,
        target_fps=float(fps),
        ema_alpha=0.25,
        deadzone=0.008,
        fallback_bbox=fallback_head_bbox,
    )

    fg_alpha_ref = _resolve_asset_path(fg_alpha_path, public_root, resolved_out)
    payload = build_vision_telemetry_payload(
        fps=fps,
        fg_alpha_ref=fg_alpha_ref,
        face_frames=face_frames,
    )
    telemetry_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    saved_preview: Optional[Path] = None
    if preview_out is not None:
        saved_preview = render_depth_preview_jpg(
            resolved_input,
            fg_alpha_path,
            preview_out.resolve(),
            fps=fps,
            total_frames=total_frames,
            face_frames=face_frames,
        )

    coverage_pct = (
        round((face_result.detected_count / float(face_result.total_samples)) * 100.0, 2)
        if face_result.total_samples > 0
        else 0.0
    )

    return VisionExtractionResult(
        elapsed_sec=round(time.perf_counter() - t_start, 2),
        face_track_elapsed_sec=round(face_elapsed, 2),
        matting_elapsed_sec=round(mat_elapsed, 2),
        total_frames=total_frames,
        fps=fps,
        work_width=work_w,
        work_height=work_h,
        downsample_ratio=used_ratio,
        face_detected_samples=face_result.detected_count,
        face_total_samples=face_result.total_samples,
        face_detection_coverage_pct=coverage_pct,
        fg_alpha_path=fg_alpha_path,
        fg_alpha_size_bytes=fg_alpha_path.stat().st_size,
        vision_telemetry_path=telemetry_path,
        alpha_verification=alpha_verif,
        preview_path=saved_preview,
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="vision.py",
        description="MotionStudio Phase 3 pure-ONNX subject matting (RVM) + 10Hz face tracking (UltraFace).",
    )
    parser.add_argument(
        "--slug",
        type=str,
        default=None,
        help="Optional project slug under motion-engine/public/ingest/<slug>/ (auto-resolves graded or cut video and out-dir).",
    )
    parser.add_argument("--input", type=Path, default=None, help="Input talking-head video path.")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help="Output directory (default: motion-engine/public/ingest/<slug>/).",
    )
    parser.add_argument("--fps", type=int, default=30, help="Target CFR FPS (default: 30).")
    parser.add_argument(
        "--max-side",
        type=int,
        default=720,
        help="Maximum long-edge resolution for RVM matting (default: 720).",
    )
    parser.add_argument(
        "--downsample-ratio",
        type=float,
        default=None,
        help="RVM encoder downsample ratio (default: 0.375 <=900px else 0.25).",
    )
    parser.add_argument(
        "--preview-out",
        type=Path,
        default=None,
        help="Optional midpoint 3-panel preview JPG path.",
    )
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    repo_root = Path(__file__).resolve().parent.parent
    public_root = _detect_public_root(repo_root)
    base_ingest_root = (public_root / "ingest") if public_root is not None else (repo_root / "public" / "ingest")

    if args.slug:
        clean_slug = args.slug.strip().lower().replace(" ", "-")
        slug_dir = base_ingest_root / clean_slug
        out_dir = args.out_dir.resolve() if args.out_dir is not None else slug_dir
        if args.input is not None:
            input_path = args.input
        elif (slug_dir / "master_video_graded.mp4").is_file():
            input_path = slug_dir / "master_video_graded.mp4"
        else:
            input_path = slug_dir / "master_video.mp4"
    else:
        if args.input is None:
            parser.error("Provide --slug <slug> or --input <video_path>.")
        input_path = args.input
        if args.out_dir is not None:
            out_dir = args.out_dir.resolve()
        else:
            out_dir = base_ingest_root / input_path.stem.lower().replace(" ", "-")

    res = run_vision_pipeline(
        input_path=input_path,
        out_dir=out_dir,
        fps=args.fps,
        max_side=args.max_side,
        downsample_ratio=args.downsample_ratio,
        preview_out=args.preview_out,
        public_root=public_root,
    )
    print(
        json.dumps(
            {
                "elapsedSec": res.elapsed_sec,
                "faceTrackSec": res.face_track_elapsed_sec,
                "mattingSec": res.matting_elapsed_sec,
                "totalFrames": res.total_frames,
                "fps": res.fps,
                "workSize": f"{res.work_width}x{res.work_height}",
                "downsampleRatio": res.downsample_ratio,
                "faceDetectionCoveragePct": res.face_detection_coverage_pct,
                "fgAlphaPath": str(res.fg_alpha_path),
                "fgAlphaSizeBytes": res.fg_alpha_size_bytes,
                "visionTelemetryPath": str(res.vision_telemetry_path),
                "alphaVerification": {
                    "width": res.alpha_verification.width,
                    "height": res.alpha_verification.height,
                    "transparentPct": res.alpha_verification.transparent_pct,
                    "opaquePct": res.alpha_verification.opaque_pct,
                    "semiPct": res.alpha_verification.semi_pct,
                    "minAlpha": res.alpha_verification.min_alpha,
                    "maxAlpha": res.alpha_verification.max_alpha,
                    "passed": res.alpha_verification.passed,
                },
                "previewPath": str(res.preview_path) if res.preview_path else None,
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
