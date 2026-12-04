"""Download official sherpa-onnx neural speech enhancement models into pipeline/models/."""

from __future__ import annotations

import argparse
import importlib
import json
import sys
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Optional


@dataclass(frozen=True)
class OnnxModelSpec:
    key: str
    filename: str
    url: str
    sample_rate: int
    description: str


MODELS_DIR = Path(__file__).resolve().parent / "models"

ONNX_MODEL_REGISTRY: dict[str, OnnxModelSpec] = {
    "dpdfnet2-48k": OnnxModelSpec(
        key="dpdfnet2-48k",
        filename="dpdfnet2_48khz_hr.onnx",
        url="https://github.com/k2-fsa/sherpa-onnx/releases/download/speech-enhancement-models/dpdfnet2_48khz_hr.onnx",
        sample_rate=48000,
        description="DPDFNet2 native 48 kHz high-resolution speech enhancement ONNX model",
    ),
    "gtcrn": OnnxModelSpec(
        key="gtcrn",
        filename="gtcrn_simple.onnx",
        url="https://github.com/k2-fsa/sherpa-onnx/releases/download/speech-enhancement-models/gtcrn_simple.onnx",
        sample_rate=16000,
        description="GTCRN lightweight 16 kHz speech enhancement ONNX model",
    ),
}

MIN_VALID_MODEL_BYTES = 100 * 1024


def supports_dpdfnet() -> bool:
    """Return True if the installed sherpa_onnx wheel exposes DPDFNet speech enhancement."""
    try:
        sherpa_onnx = importlib.import_module("sherpa_onnx")
        return hasattr(sherpa_onnx, "OfflineSpeechDenoiserDpdfNetModelConfig")
    except Exception:
        return False


def select_default_model_key() -> str:
    """Choose dpdfnet2-48k when supported by installed sherpa-onnx, else gtcrn."""
    return "dpdfnet2-48k" if supports_dpdfnet() else "gtcrn"


def resolve_model_spec(model_key: str = "auto") -> OnnxModelSpec:
    norm = model_key.strip().lower()
    if norm == "auto":
        norm = select_default_model_key()
    if norm == "dpdfnet2-48k" and not supports_dpdfnet():
        norm = "gtcrn"
    if norm not in ONNX_MODEL_REGISTRY:
        raise ValueError(
            f"Unknown ONNX speech enhancement model '{model_key}'. "
            f"Expected one of: {', '.join(ONNX_MODEL_REGISTRY.keys())} or 'auto'."
        )
    return ONNX_MODEL_REGISTRY[norm]


def download_onnx_model(
    model_key: str = "auto",
    *,
    dest_dir: Optional[Path] = None,
    force: bool = False,
    timeout_sec: int = 120,
) -> Path:
    """Download the requested sherpa-onnx speech enhancement model atomically."""
    spec = resolve_model_spec(model_key)
    target_dir = (dest_dir or MODELS_DIR).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)
    target_path = (target_dir / spec.filename).resolve()
    if target_path.parent != target_dir:
        raise ValueError(f"Unsafe target path resolved outside model directory: {target_path}")

    if target_path.is_file() and not force and target_path.stat().st_size >= MIN_VALID_MODEL_BYTES:
        return target_path

    if not spec.url.startswith("https://"):
        raise ValueError(f"Refusing non-HTTPS model URL: {spec.url}")

    tmp_path = target_path.with_name(f"{spec.filename}.tmp")
    req = urllib.request.Request(
        spec.url,
        headers={"User-Agent": "MotionStudio-Pipeline/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp, open(tmp_path, "wb") as out_fh:
            while True:
                chunk = resp.read(1024 * 256)
                if not chunk:
                    break
                out_fh.write(chunk)

        size_bytes = tmp_path.stat().st_size if tmp_path.is_file() else 0
        if size_bytes < MIN_VALID_MODEL_BYTES:
            raise RuntimeError(
                f"Downloaded model file {tmp_path} looks truncated ({size_bytes} bytes < {MIN_VALID_MODEL_BYTES})."
            )
        tmp_path.replace(target_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise

    return target_path


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="download_models.py",
        description="Download official sherpa-onnx neural speech enhancement weights into pipeline/models/.",
    )
    parser.add_argument(
        "--model",
        choices=["auto", "dpdfnet2-48k", "gtcrn"],
        default="auto",
        help="Speech enhancement model to download (default: auto -> dpdfnet2-48k if supported, else gtcrn).",
    )
    parser.add_argument(
        "--dest",
        type=Path,
        default=MODELS_DIR,
        help="Target directory for .onnx model files (default: pipeline/models/).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Re-download even if model file already exists.",
    )
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    spec = resolve_model_spec(args.model)
    out_path = download_onnx_model(
        spec.key,
        dest_dir=args.dest,
        force=args.force,
    )
    print(
        json.dumps(
            {
                "modelKey": spec.key,
                "sampleRate": spec.sample_rate,
                "path": str(out_path),
                "sizeBytes": out_path.stat().st_size,
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
