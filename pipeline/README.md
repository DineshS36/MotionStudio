# MotionStudio Phase 1 — Production Audio, Smart-Cut & Telemetry Pipeline

Deterministic local ingest pipeline converting raw talking-head video (`.mp4`/`.mov`) or voiceover audio (`.wav`/`.mp3`/`.m4a`) into broadcast-mastered audio (`-14 LUFS`), CFR-locked jump-cut media with crossfaded edits, and frame-accurate `studio_telemetry.json`.

## Setup (Windows 11 / Python 3.11)

`pipeline/.venv` uses **CPython 3.11** via `uv` for clean prebuilt wheels (`faster-whisper`, `onnxruntime`, `numpy`, `pytest`) without polluting global Python.

```powershell
# From C:\MotionStudio
uv venv --python 3.11 pipeline\.venv
uv pip install --python pipeline\.venv\Scripts\python.exe -r pipeline\requirements.txt
```

### Prerequisites
- `ffmpeg` and `ffprobe` on `PATH`
- Python `3.11` (managed in `pipeline/.venv`)

## Architecture

- **`audio_dsp.py`**: Deterministic 48 kHz mono extraction, neural DeepFilterNet3 or FFmpeg `afftdn` (gain-smoothed) cleanup, broadcast voice EQ/de-ess/compression/limiter chain, and two-pass EBU R128 loudness normalization (`-14 LUFS`, `-1.5 dBTP`).
- **`smart_cut.py`**: Silero VAD ONNX (`faster_whisper.vad`) + `faster-whisper` (`int8`, CPU) word alignment, safe isolated-filler & dead-air removal with breath padding, CFR frame-locked single-pass video `select` cutting, and triangular `acrossfade` audio stitching.
- **`telemetry.py`**: Crossfade-compensated post-cut timestamp remapping, `<= 33ms` FFprobe sync verification, smart 1–4 word caption chunking, per-frame RMS energy envelope, and vocal emphasis peak detection.
- **`tts_adapter.py`**: Pluggable `TTSBackend` interface with Kokoro, Edge TTS, and built-in Windows SAPI adapters for voice-only workflows.
- **`ingest.py`**: Unified CLI entrypoint.

## CLI Usage

```powershell
.\pipeline\.venv\Scripts\python.exe .\pipeline\ingest.py `
  --input .\raw.mp4 `
  --fps 30 `
  --mode talking-head `
  --denoise auto `
  --cut-silence true `
  --cut-fillers true `
  --max-pause-ms 350 `
  --pad-lead-ms 90 `
  --pad-tail-ms 110 `
  --crossfade-ms 15 `
  --whisper-model base.en `
  --max-caption-words 4 `
  --target-lufs -14
```

### Output Artifacts (`--out-dir`, default `motion-engine/public/ingest/<slug>`)
- `clean_voice.wav` — Mastered, uncut 48 kHz mono PCM voice audio (`-14 LUFS`)
- `master_voice.wav` — Mastered, smart-cut 48 kHz mono PCM voice audio (`-14 LUFS`)
- `master_video.mp4` — CFR-locked H.264/AAC intermediate synced to `master_voice.wav` (video inputs only)
- `cuts.json` — Human-readable Edit Decision List (`speech` / `silence` / `filler`)
- `studio_telemetry.json` — Canonical telemetry manifest validated by `motion-engine/src/pipeline/telemetry.schema.ts`

## Running Tests

```powershell
.\pipeline\.venv\Scripts\python.exe -m pytest .\pipeline\tests\test_pipeline.py -v
```
