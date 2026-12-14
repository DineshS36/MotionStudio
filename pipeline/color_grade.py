"""Deterministic FFmpeg video color grading engine with studio presets and LUT support."""

from __future__ import annotations

import argparse
import copy
import json
import shutil
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Optional, Union

try:
    from .audio_dsp import probe_media, run_ffmpeg
except ImportError:
    from audio_dsp import probe_media, run_ffmpeg

ALLOWED_CURVE_CHANNELS = frozenset({"master", "all", "r", "red", "g", "green", "b", "blue"})


@dataclass
class GradeSpec:
    exposure: float = 0.0
    contrast: float = 1.0
    saturation: float = 1.0
    gamma: float = 1.0
    shadows: list[float] = field(default_factory=lambda: [0.0, 0.0, 0.0])
    midtones: list[float] = field(default_factory=lambda: [0.0, 0.0, 0.0])
    highlights: list[float] = field(default_factory=lambda: [0.0, 0.0, 0.0])
    curves: dict[str, str] = field(default_factory=dict)
    lut_path: Optional[str] = None
    denoise_strength: float = 0.0
    sharpen: float = 0.0
    vignette: float = 0.0
    hflip: bool = False


GRADE_PRESETS: dict[str, dict[str, Any]] = {
    "clean-neutral": {
        "exposure": 0.0,
        "contrast": 1.02,
        "saturation": 0.98,
        "gamma": 1.06,
        "shadows": [-0.01, -0.01, 0.02],
        "midtones": [-0.01, -0.02, 0.04],
        "highlights": [-0.01, -0.02, 0.04],
        "curves": {"master": "0/0 0.10/0.08 0.40/0.45 0.78/0.83 1/1"},
        "lut_path": None,
        "denoise_strength": 0.25,
        "sharpen": 0.30,
        "vignette": 0.12,
        "hflip": False,
    },
    "cyber-studio": {
        "exposure": 0.0,
        "contrast": 1.02,
        "saturation": 0.98,
        "gamma": 1.08,
        "shadows": [-0.04, -0.01, 0.05],
        "midtones": [-0.01, -0.02, 0.04],
        "highlights": [-0.01, -0.02, 0.04],
        "curves": {"master": "0/0 0.10/0.08 0.38/0.44 0.75/0.82 1/1"},
        "lut_path": None,
        "denoise_strength": 0.30,
        "sharpen": 0.35,
        "vignette": 0.22,
        "hflip": False,
    },
    "obsidian-studio": {
        "exposure": 0.0,
        "contrast": 1.04,
        "saturation": 0.96,
        "gamma": 1.04,
        "shadows": [-0.015, -0.015, 0.025],
        "midtones": [0.005, -0.035, 0.015],
        "highlights": [0.0, -0.018, 0.012],
        "curves": {"master": "0/0 0.06/0.065 0.28/0.30 0.72/0.77 0.94/0.95 1/1"},
        "lut_path": None,
        "denoise_strength": 0.22,
        "sharpen": 0.54,
        "vignette": 0.12,
        "hflip": False,
    },
    "warm-editorial": {
        "exposure": 0.01,
        "contrast": 1.07,
        "saturation": 1.06,
        "gamma": 1.01,
        "shadows": [-0.02, -0.01, 0.02],
        "midtones": [0.02, 0.0, -0.02],
        "highlights": [0.04, 0.01, -0.04],
        "curves": {"master": "0/0 0.25/0.23 0.75/0.77 1/1"},
        "lut_path": None,
    },
    "high-contrast-mono": {
        "exposure": 0.0,
        "contrast": 1.22,
        "saturation": 0.0,
        "gamma": 0.96,
        "shadows": [0.0, 0.0, 0.0],
        "midtones": [0.0, 0.0, 0.0],
        "highlights": [0.0, 0.0, 0.0],
        "curves": {"master": "0/0 0.22/0.16 0.78/0.84 1/1"},
        "lut_path": None,
    },
}


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


def _clamp_rgb_triplet(raw: Any, name: str) -> list[float]:
    if raw is None:
        return [0.0, 0.0, 0.0]
    if not isinstance(raw, (list, tuple)) or len(raw) != 3:
        raise ValueError(f"Expected 3-element [r, g, b] list for '{name}', got: {raw!r}")
    return [round(_clamp(float(v), -0.5, 0.5), 4) for v in raw]


def _escape_ffmpeg_path(path_str: str) -> str:
    """Escape a filesystem path safely for FFmpeg filter arguments (Windows drive ':' and backslashes)."""
    normalized = str(Path(path_str).resolve()).replace("\\", "/")
    normalized = normalized.replace(":", "\\:")
    normalized = normalized.replace("'", "\\'")
    return normalized


def _spec_to_dict(grade_spec: Union[GradeSpec, dict[str, Any]]) -> dict[str, Any]:
    if isinstance(grade_spec, GradeSpec):
        return asdict(grade_spec)
    if isinstance(grade_spec, dict):
        return dict(grade_spec)
    raise TypeError(f"Expected GradeSpec or dict, got {type(grade_spec).__name__}")


def resolve_grade_spec(
    preset: Optional[str] = None,
    overrides: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Merge an optional built-in preset with custom overrides and clamp all parameters."""
    merged: dict[str, Any] = asdict(GradeSpec())

    if preset is not None:
        preset_key = preset.strip().lower()
        if preset_key and preset_key != "none":
            if preset_key not in GRADE_PRESETS:
                raise ValueError(
                    f"Unknown grade preset '{preset}'. Available: {', '.join(GRADE_PRESETS.keys())}"
                )
            preset_data = copy.deepcopy(GRADE_PRESETS[preset_key])
            merged.update(preset_data)

    if overrides:
        norm = dict(overrides)
        if "lutPath" in norm and "lut_path" not in norm:
            norm["lut_path"] = norm.pop("lutPath")
        if "denoiseStrength" in norm and "denoise_strength" not in norm:
            norm["denoise_strength"] = norm.pop("denoiseStrength")
        for key in (
            "exposure",
            "contrast",
            "saturation",
            "gamma",
            "shadows",
            "midtones",
            "highlights",
            "lut_path",
            "denoise_strength",
            "sharpen",
            "vignette",
            "hflip",
        ):
            if key in norm and norm[key] is not None:
                merged[key] = copy.deepcopy(norm[key])
        if "curves" in norm and norm["curves"] is not None:
            if not isinstance(norm["curves"], dict):
                raise ValueError("Grade 'curves' must be a dict mapping channel names to point strings.")
            existing_curves = dict(merged.get("curves") or {})
            existing_curves.update(norm["curves"])
            merged["curves"] = existing_curves

    merged["exposure"] = round(_clamp(float(merged.get("exposure", 0.0)), -1.0, 1.0), 4)
    merged["contrast"] = round(_clamp(float(merged.get("contrast", 1.0)), 0.5, 2.0), 4)
    merged["saturation"] = round(_clamp(float(merged.get("saturation", 1.0)), 0.0, 2.0), 4)
    merged["gamma"] = round(_clamp(float(merged.get("gamma", 1.0)), 0.5, 2.0), 4)
    merged["shadows"] = _clamp_rgb_triplet(merged.get("shadows"), "shadows")
    merged["midtones"] = _clamp_rgb_triplet(merged.get("midtones"), "midtones")
    merged["highlights"] = _clamp_rgb_triplet(merged.get("highlights"), "highlights")
    merged["denoise_strength"] = round(_clamp(float(merged.get("denoise_strength", 0.0)), 0.0, 1.0), 4)
    merged["sharpen"] = round(_clamp(float(merged.get("sharpen", 0.0)), 0.0, 1.0), 4)
    merged["vignette"] = round(_clamp(float(merged.get("vignette", 0.0)), 0.0, 1.0), 4)
    merged["hflip"] = bool(merged.get("hflip", False))

    raw_curves = merged.get("curves") or {}
    clean_curves: dict[str, str] = {}
    for ch, expr in raw_curves.items():
        ch_norm = str(ch).strip().lower()
        if ch_norm not in ALLOWED_CURVE_CHANNELS:
            raise ValueError(
                f"Unsupported curves channel '{ch}'. Expected one of: {sorted(ALLOWED_CURVE_CHANNELS)}"
            )
        expr_clean = str(expr).strip()
        if expr_clean:
            clean_curves[ch_norm] = expr_clean
    merged["curves"] = clean_curves

    lut_val = merged.get("lut_path")
    if lut_val is not None and str(lut_val).strip():
        lut_file = Path(str(lut_val)).expanduser().resolve()
        if not lut_file.is_file():
            raise FileNotFoundError(f"LUT .cube file not found: {lut_file}")
        merged["lut_path"] = str(lut_file)
    else:
        merged["lut_path"] = None

    return merged


def build_grade_filtergraph(grade_spec: Union[GradeSpec, dict[str, Any]]) -> str:
    """Compile a GradeSpec or dict into a deterministic FFmpeg video filtergraph string."""
    raw = _spec_to_dict(grade_spec)
    spec = resolve_grade_spec(overrides=raw)
    filters: list[str] = []

    if spec["hflip"]:
        filters.append("hflip")

    if spec["denoise_strength"] > 1e-6:
        d = spec["denoise_strength"]
        ls = round(d * 3.43, 2)
        lt = round(d * 8.57, 2)
        filters.append(f"hqdn3d={ls:.2f}:{ls:.2f}:{lt:.2f}:{lt:.2f}")

    if spec["lut_path"]:
        escaped_lut = _escape_ffmpeg_path(spec["lut_path"])
        filters.append(f"lut3d=file='{escaped_lut}'")

    eq_parts: list[str] = []
    if abs(spec["exposure"]) > 1e-6:
        eq_parts.append(f"brightness={spec['exposure']:.4f}")
    if abs(spec["contrast"] - 1.0) > 1e-6:
        eq_parts.append(f"contrast={spec['contrast']:.4f}")
    if abs(spec["saturation"] - 1.0) > 1e-6:
        eq_parts.append(f"saturation={spec['saturation']:.4f}")
    if abs(spec["gamma"] - 1.0) > 1e-6:
        eq_parts.append(f"gamma={spec['gamma']:.4f}")
    if eq_parts:
        filters.append("eq=" + ":".join(eq_parts))

    rs, gs, bs = spec["shadows"]
    rm, gm, bm = spec["midtones"]
    rh, gh, bh = spec["highlights"]
    if any(abs(v) > 1e-6 for v in (rs, gs, bs, rm, gm, bm, rh, gh, bh)):
        filters.append(
            "colorbalance="
            f"rs={rs:.4f}:gs={gs:.4f}:bs={bs:.4f}:"
            f"rm={rm:.4f}:gm={gm:.4f}:bm={bm:.4f}:"
            f"rh={rh:.4f}:gh={gh:.4f}:bh={bh:.4f}:pl=1"
        )

    if spec["curves"]:
        curve_parts = [f"{ch}='{expr}'" for ch, expr in spec["curves"].items()]
        filters.append("curves=" + ":".join(curve_parts))

    if spec["sharpen"] > 1e-6:
        la = 0.15 + spec["sharpen"] * 0.50
        filters.append(f"unsharp=5:5:{la:.3f}:5:5:0.0")

    if spec["vignette"] > 1e-6:
        angle_rad = 0.12 + spec["vignette"] * 0.42
        filters.append(f"vignette=angle={angle_rad:.4f}")

    return ",".join(filters)


def apply_color_grade(
    input_video: Path,
    output_video: Path,
    grade_spec: Union[GradeSpec, dict[str, Any]],
    *,
    fps: Optional[int] = None,
) -> Path:
    """Apply a deterministic color grade to input_video and write CFR-safe H.264 MP4."""
    probe = probe_media(input_video)
    if not probe.has_video:
        raise ValueError(f"Input file has no video stream: {input_video}")

    output_video.parent.mkdir(parents=True, exist_ok=True)
    grade_vf = build_grade_filtergraph(grade_spec)

    if not grade_vf and fps is None:
        shutil.copy2(input_video, output_video)
        return output_video

    vf_parts: list[str] = []
    if fps is not None:
        vf_parts.append(f"fps={fps}")
    if grade_vf:
        vf_parts.append(grade_vf)
    vf_expr = ",".join(vf_parts)

    cmd: list[str] = ["-y", "-i", str(input_video)]
    if vf_expr:
        cmd.extend(["-vf", vf_expr])
    cmd.extend(
        [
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
        ]
    )
    if fps is not None:
        cmd.extend(["-fps_mode", "cfr", "-r", str(fps)])
    if probe.has_audio:
        cmd.extend(["-c:a", "copy"])
    else:
        cmd.append("-an")
    cmd.extend(["-movflags", "+faststart", str(output_video)])

    run_ffmpeg(cmd)
    return output_video


def render_before_after_comparison(
    input_video: Path,
    out_jpg: Path,
    grade_spec: Union[GradeSpec, dict[str, Any]],
    *,
    time_s: float = 1.0,
    panel_width: int = 540,
) -> Path:
    """Render a side-by-side before | after JPEG frame at time_s using FFmpeg hstack."""
    probe = probe_media(input_video)
    if not probe.has_video:
        raise ValueError(f"Input file has no video stream: {input_video}")

    dur_s = max(0.0, probe.duration_ms / 1000.0)
    seek_s = min(max(0.0, time_s), max(0.0, dur_s - 0.05))
    out_jpg.parent.mkdir(parents=True, exist_ok=True)

    grade_vf = build_grade_filtergraph(grade_spec)
    after_stage = f"[r_in]{grade_vf}[after]" if grade_vf else "[r_in]null[after]"
    filter_complex = (
        f"[0:v]scale={panel_width}:-2,split=2[before][r_in];"
        f"{after_stage};"
        "[before][after]hstack=inputs=2[out]"
    )
    run_ffmpeg(
        [
            "-y",
            "-ss",
            f"{seek_s:.3f}",
            "-i",
            str(input_video),
            "-filter_complex",
            filter_complex,
            "-map",
            "[out]",
            "-frames:v",
            "1",
            "-q:v",
            "2",
            str(out_jpg),
        ]
    )
    return out_jpg


def load_grade_overrides(raw_or_path: Optional[str]) -> Optional[dict[str, Any]]:
    """Load grade overrides from either a JSON file path or an inline JSON object string."""
    if not raw_or_path or not raw_or_path.strip():
        return None
    stripped = raw_or_path.strip()
    if stripped.startswith("{"):
        data = json.loads(stripped)
    else:
        p = Path(stripped).expanduser().resolve()
        if not p.is_file():
            raise FileNotFoundError(f"Grade JSON file not found: {p}")
        data = json.loads(p.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Grade JSON must decode to a JSON object.")
    return data


def _resolve_ingest_dir(slug: str) -> Path:
    repo_root = Path(__file__).resolve().parent.parent
    engine_public = repo_root / "motion-engine" / "public"
    public_root = engine_public if engine_public.is_dir() else (repo_root / "public")
    clean_slug = slug.strip().lower().replace(" ", "-")
    return public_root / "ingest" / clean_slug


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="color_grade.py",
        description="MotionStudio Phase 2.5 deterministic FFmpeg color grading engine.",
    )
    parser.add_argument(
        "--slug",
        type=str,
        default=None,
        help="Optional project slug under motion-engine/public/ingest/<slug>/ (auto-resolves input, graded output, and before_after.jpg).",
    )
    parser.add_argument("--input", type=Path, default=None, help="Input video file.")
    parser.add_argument("--output", type=Path, default=None, help="Graded output video file.")
    parser.add_argument(
        "--preset",
        choices=["none", *GRADE_PRESETS.keys()],
        default="none",
        help="Built-in studio color grade preset.",
    )
    parser.add_argument(
        "--grade-json",
        type=str,
        default=None,
        help="Path to JSON file or inline JSON object with grade parameter overrides.",
    )
    parser.add_argument(
        "--hflip",
        action="store_true",
        help="Horizontally un-mirror selfie/front-camera footage.",
    )
    parser.add_argument("--fps", type=int, default=None, help="Optional CFR target FPS.")
    parser.add_argument(
        "--compare-out",
        type=Path,
        default=None,
        help="Optional output JPEG path for side-by-side before | after comparison.",
    )
    parser.add_argument(
        "--no-compare",
        action="store_true",
        help="Skip writing default before_after.jpg when using --slug.",
    )
    parser.add_argument(
        "--compare-at",
        type=float,
        default=1.0,
        help="Timestamp in seconds for --compare-out frame (default: 1.0).",
    )
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.slug:
        ingest_dir = _resolve_ingest_dir(args.slug)
        input_path = args.input or (ingest_dir / "master_video.mp4")
        output_path = args.output or (ingest_dir / "master_video_graded.mp4")
        compare_out = None if args.no_compare else (args.compare_out or (ingest_dir / "before_after.jpg"))
    else:
        if args.input is None or args.output is None:
            parser.error("Provide --slug <slug> or both --input and --output.")
        input_path = args.input
        output_path = args.output
        compare_out = args.compare_out

    overrides = load_grade_overrides(args.grade_json) or {}
    if args.hflip:
        overrides["hflip"] = True
    spec = resolve_grade_spec(preset=args.preset, overrides=overrides or None)
    apply_color_grade(input_path, output_path, spec, fps=args.fps)

    summary: dict[str, Any] = {
        "input": str(input_path),
        "output": str(output_path),
        "preset": args.preset,
        "filtergraph": build_grade_filtergraph(spec),
        "spec": spec,
    }
    if compare_out is not None:
        render_before_after_comparison(
            input_path,
            compare_out,
            spec,
            time_s=args.compare_at,
        )
        summary["compareOut"] = str(compare_out)

    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
