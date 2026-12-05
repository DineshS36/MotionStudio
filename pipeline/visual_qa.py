"""Zero-dependency numeric color scopes and frame inspection utilities via FFmpeg + NumPy."""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from typing import Any, Optional

import numpy as np

try:
    from .audio_dsp import probe_media, run_ffmpeg
except ImportError:
    from audio_dsp import probe_media, run_ffmpeg


def _decode_rgb_frame_at(
    video_path: Path,
    *,
    time_s: float,
    width: int,
    height: int,
) -> np.ndarray:
    """Decode a single RGB24 frame at time_s scaled to (height, width, 3) float32 in [0, 1]."""
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-nostdin",
        "-v",
        "error",
        "-ss",
        f"{max(0.0, time_s):.3f}",
        "-i",
        str(video_path),
        "-frames:v",
        "1",
        "-vf",
        f"scale={width}:{height}",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, capture_output=True, check=False)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"FFmpeg frame decode failed ({proc.returncode}): {err}")

    expected_bytes = width * height * 3
    buf = proc.stdout
    if len(buf) < expected_bytes:
        raise RuntimeError(
            f"Decoded raw frame truncated for {video_path} at {time_s:.3f}s "
            f"(got {len(buf)} bytes, expected {expected_bytes})."
        )
    frame = np.frombuffer(buf[:expected_bytes], dtype=np.uint8).reshape(height, width, 3)
    return frame.astype(np.float32) / 255.0


def inspect_scopes(
    video_path: Path,
    *,
    time_s: Optional[float] = None,
    num_samples: int = 5,
) -> dict[str, Any]:
    """Compute Rec.709 luma, clipping, RGB cast, saturation, and automated visual warnings."""
    probe = probe_media(video_path)
    if not probe.has_video:
        raise ValueError(f"Input media has no video stream: {video_path}")

    orig_w = probe.width or 480
    orig_h = probe.height or 480
    scaled_w = max(2, (min(480, orig_w) // 2) * 2)
    scaled_h = max(2, (int(round(orig_h * scaled_w / max(1, orig_w))) // 2) * 2)

    duration_s = max(0.0, probe.duration_ms / 1000.0)
    max_seek_s = max(0.0, duration_s - 0.05)

    if time_s is not None:
        sample_times = [min(max(0.0, float(time_s)), max_seek_s)]
    else:
        count = max(1, int(num_samples))
        if count == 1 or max_seek_s <= 0.05:
            sample_times = [min(max_seek_s, 0.5 * duration_s)]
        else:
            sample_times = [
                float(t)
                for t in np.linspace(0.05 * max_seek_s, 0.95 * max_seek_s, count)
            ]

    frames = np.stack(
        [
            _decode_rgb_frame_at(video_path, time_s=t, width=scaled_w, height=scaled_h)
            for t in sample_times
        ],
        axis=0,
    )

    r = frames[..., 0]
    g = frames[..., 1]
    b = frames[..., 2]
    luma = (0.2126 * r) + (0.7152 * g) + (0.0722 * b)

    luma_min = float(np.min(luma))
    luma_max = float(np.max(luma))
    luma_mean = float(np.mean(luma))
    luma_p05 = float(np.percentile(luma, 5))
    luma_p95 = float(np.percentile(luma, 95))
    dynamic_range = luma_p95 - luma_p05
    shadow_clip_pct = float(np.mean(luma < 0.03) * 100.0)
    highlight_clip_pct = float(np.mean(luma > 0.97) * 100.0)

    y0 = max(0, min(scaled_h - 1, int(round(0.20 * scaled_h))))
    y1 = max(y0 + 1, min(scaled_h, int(round(0.75 * scaled_h))))
    x0 = max(0, min(scaled_w - 1, int(round(0.25 * scaled_w))))
    x1 = max(x0 + 1, min(scaled_w, int(round(0.75 * scaled_w))))
    center_mask = np.zeros((scaled_h, scaled_w), dtype=bool)
    center_mask[y0:y1, x0:x1] = True
    center_luma_mean = float(np.mean(luma[:, center_mask]))
    border_luma_mean = float(np.mean(luma[:, ~center_mask])) if np.any(~center_mask) else center_luma_mean
    subject_bg_delta = center_luma_mean - border_luma_mean

    r_mean = float(np.mean(r))
    g_mean = float(np.mean(g))
    b_mean = float(np.mean(b))
    neutral_mean = (r_mean + g_mean + b_mean) / 3.0
    r_cast = r_mean - neutral_mean
    g_cast = g_mean - neutral_mean
    b_cast = b_mean - neutral_mean

    cmax = np.max(frames, axis=-1)
    cmin = np.min(frames, axis=-1)
    saturation = (cmax - cmin) / (cmax + 1e-6)
    saturation_mean = float(np.mean(saturation))

    neutral_mask = (saturation < 0.18) & (luma >= 0.18) & (luma <= 0.92)
    neutral_pixel_pct = float(np.mean(neutral_mask) * 100.0)
    if neutral_pixel_pct >= 2.0:
        nr = float(np.mean(r[neutral_mask]))
        ng = float(np.mean(g[neutral_mask]))
        nb = float(np.mean(b[neutral_mask]))
        n_avg = (nr + ng + nb) / 3.0
        nr_cast = nr - n_avg
        ng_cast = ng - n_avg
        nb_cast = nb - n_avg
    else:
        nr, ng, nb = r_mean, g_mean, b_mean
        nr_cast, ng_cast, nb_cast = r_cast, g_cast, b_cast

    warnings: list[str] = []
    if highlight_clip_pct > 2.0:
        warnings.append("HIGHLIGHT_CLIPPING (>2%)")
    if shadow_clip_pct > 5.0:
        warnings.append("SHADOW_CLIPPING (>5%)")
    if luma_mean < 0.28:
        warnings.append("UNDEREXPOSED (luma_mean < 0.28)")
    if luma_mean > 0.78:
        warnings.append("OVEREXPOSED (luma_mean > 0.78)")
    if dynamic_range < 0.55:
        warnings.append("FLAT_CONTRAST (dynamic_range < 0.55)")
    if luma_p05 > 0.12:
        warnings.append("WASHED_BLACKS (luma_p05 > 0.12)")
    if subject_bg_delta < -0.05:
        warnings.append("SUBJECT_DARKER_THAN_BG (subject_bg_delta < -0.05)")
    if (nr_cast > 0.025 and nb_cast < -0.025) or (((nr + ng) * 0.5) - nb > 0.045):
        warnings.append("WARM_CAST")
    elif nb_cast > 0.03 and nr_cast < -0.02:
        warnings.append("COOL_CAST")

    return {
        "video": str(video_path),
        "samplesAnalyzed": len(sample_times),
        "sampleTimesSec": [round(t, 3) for t in sample_times],
        "luma_min": round(luma_min, 4),
        "luma_max": round(luma_max, 4),
        "luma_mean": round(luma_mean, 4),
        "luma_p05": round(luma_p05, 4),
        "luma_p95": round(luma_p95, 4),
        "dynamic_range": round(dynamic_range, 4),
        "shadow_clip_pct": round(shadow_clip_pct, 3),
        "highlight_clip_pct": round(highlight_clip_pct, 3),
        "center_luma_mean": round(center_luma_mean, 4),
        "border_luma_mean": round(border_luma_mean, 4),
        "subject_bg_delta": round(subject_bg_delta, 4),
        "rgb_mean": {
            "r": round(r_mean, 4),
            "g": round(g_mean, 4),
            "b": round(b_mean, 4),
        },
        "rgb_cast": {
            "r": round(r_cast, 4),
            "g": round(g_cast, 4),
            "b": round(b_cast, 4),
        },
        "neutral_pixel_pct": round(neutral_pixel_pct, 3),
        "neutral_rgb_cast": {
            "r": round(nr_cast, 4),
            "g": round(ng_cast, 4),
            "b": round(nb_cast, 4),
        },
        "saturation_mean": round(saturation_mean, 4),
        "warnings": warnings,
    }


def grab_frames(
    video_path: Path,
    out_path: Path,
    *,
    mode: str = "single",
    time_s: float = 1.0,
    cols: int = 3,
    rows: int = 3,
    tile_width: int = 480,
) -> Path:
    """Extract a single frame JPEG or an evenly distributed contact sheet JPEG via FFmpeg."""
    probe = probe_media(video_path)
    if not probe.has_video:
        raise ValueError(f"Input media has no video stream: {video_path}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    norm_mode = mode.strip().lower()
    duration_s = max(0.1, probe.duration_ms / 1000.0)

    if norm_mode == "single":
        seek_s = min(max(0.0, float(time_s)), max(0.0, duration_s - 0.05))
        run_ffmpeg(
            [
                "-y",
                "-ss",
                f"{seek_s:.3f}",
                "-i",
                str(video_path),
                "-frames:v",
                "1",
                "-q:v",
                "2",
                str(out_path),
            ]
        )
        return out_path

    if norm_mode == "contact_sheet":
        c = max(1, int(cols))
        r = max(1, int(rows))
        w = max(64, (int(tile_width) // 2) * 2)
        total_tiles = c * r
        sample_fps = max(0.2, (total_tiles + 0.5) / duration_s)
        vf_expr = f"fps={sample_fps:.6f},scale={w}:-2,tile={c}x{r}"
        run_ffmpeg(
            [
                "-y",
                "-i",
                str(video_path),
                "-vf",
                vf_expr,
                "-frames:v",
                "1",
                "-q:v",
                "2",
                str(out_path),
            ]
        )
        return out_path

    raise ValueError(f"Unsupported grab_frames mode '{mode}'. Expected 'single' or 'contact_sheet'.")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="visual_qa.py",
        description="MotionStudio Phase 2.5 numeric color scopes and frame grabber.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_scopes = sub.add_parser("scopes", help="Inspect numeric RGB/luma/clipping scopes.")
    p_scopes.add_argument("--input", type=Path, required=True, help="Video file path.")
    p_scopes.add_argument("--time", type=float, default=None, help="Single timestamp in seconds.")
    p_scopes.add_argument("--num-samples", type=int, default=5, help="Number of sampled frames when --time is omitted.")

    p_grab = sub.add_parser("grab", help="Grab a single frame or contact sheet JPEG.")
    p_grab.add_argument("--input", type=Path, required=True, help="Video file path.")
    p_grab.add_argument("--out", type=Path, required=True, help="Output JPEG path.")
    p_grab.add_argument("--mode", choices=["single", "contact_sheet"], default="single")
    p_grab.add_argument("--time", type=float, default=1.0, help="Timestamp in seconds for single mode.")
    p_grab.add_argument("--cols", type=int, default=3, help="Contact sheet columns.")
    p_grab.add_argument("--rows", type=int, default=3, help="Contact sheet rows.")
    p_grab.add_argument("--tile-width", type=int, default=480, help="Width per contact sheet tile.")

    return parser


def main(argv: Optional[list[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "scopes":
        report = inspect_scopes(args.input, time_s=args.time, num_samples=args.num_samples)
        print(json.dumps(report, indent=2))
        return 0
    if args.command == "grab":
        out = grab_frames(
            args.input,
            args.out,
            mode=args.mode,
            time_s=args.time,
            cols=args.cols,
            rows=args.rows,
            tile_width=args.tile_width,
        )
        print(json.dumps({"out": str(out), "mode": args.mode}, indent=2))
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
