"""Pluggable TTS adapter interface for voice-only / synthetic narration mode."""

from __future__ import annotations

import importlib
import subprocess
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

try:
    from .audio_dsp import extract_mono_wav, probe_duration_ms
except ImportError:
    from audio_dsp import extract_mono_wav, probe_duration_ms


@dataclass(frozen=True)
class TTSResult:
    audio_path: Path
    backend: str
    duration_ms: int
    voice: Optional[str] = None


class TTSBackend(ABC):
    """Abstract voice synthesis backend for MotionStudio voiceover workflows."""

    name: str = "base"

    @abstractmethod
    def is_available(self) -> bool:
        """Return True if this backend's runtime dependencies are installed."""

    @abstractmethod
    def synthesize(
        self,
        text: str,
        out_wav: Path,
        *,
        voice: Optional[str] = None,
    ) -> TTSResult:
        """Synthesize spoken narration text into a 48kHz mono PCM WAV file."""


class KokoroTTSAdapter(TTSBackend):
    """Local Kokoro ONNX neural TTS adapter hook."""

    name = "kokoro"

    def is_available(self) -> bool:
        return importlib.util.find_spec("kokoro_onnx") is not None or importlib.util.find_spec("kokoro") is not None

    def synthesize(
        self,
        text: str,
        out_wav: Path,
        *,
        voice: Optional[str] = None,
    ) -> TTSResult:
        if not self.is_available():
            raise RuntimeError(
                "Kokoro TTS backend requested, but neither 'kokoro_onnx' nor 'kokoro' is installed "
                "in pipeline/.venv. Install kokoro-onnx + model weights or pass a recorded voiceover via --input."
            )
        raise RuntimeError(
            "Kokoro TTS package detected, but local model weights path must be configured in KokoroTTSAdapter."
        )


class EdgeTTSAdapter(TTSBackend):
    """Microsoft Edge neural TTS adapter hook (requires edge-tts package)."""

    name = "edge-tts"

    def is_available(self) -> bool:
        return importlib.util.find_spec("edge_tts") is not None

    def synthesize(
        self,
        text: str,
        out_wav: Path,
        *,
        voice: Optional[str] = None,
    ) -> TTSResult:
        if not self.is_available():
            raise RuntimeError(
                "Edge TTS backend requested, but 'edge-tts' is not installed in pipeline/.venv. "
                "Install it with `uv pip install edge-tts` or pass a recorded voiceover via --input."
            )
        import asyncio
        import edge_tts

        selected_voice = voice or "en-US-AndrewNeural"
        out_wav.parent.mkdir(parents=True, exist_ok=True)
        tmp_mp3 = out_wav.with_suffix(".edge_tmp.mp3")

        async def _run() -> None:
            communicate = edge_tts.Communicate(text, selected_voice)
            await communicate.save(str(tmp_mp3))

        asyncio.run(_run())
        extract_mono_wav(tmp_mp3, out_wav, sample_rate=48000)
        tmp_mp3.unlink(missing_ok=True)
        return TTSResult(
            audio_path=out_wav,
            backend=self.name,
            duration_ms=probe_duration_ms(out_wav),
            voice=selected_voice,
        )


class WindowsSAPITTSAdapter(TTSBackend):
    """Built-in Windows System.Speech offline synthesis hook for local voiceover prototyping."""

    name = "windows-sapi"

    def is_available(self) -> bool:
        return os_is_windows()

    def synthesize(
        self,
        text: str,
        out_wav: Path,
        *,
        voice: Optional[str] = None,
    ) -> TTSResult:
        if not self.is_available():
            raise RuntimeError("Windows SAPI TTS is only supported on Windows.")
        out_wav.parent.mkdir(parents=True, exist_ok=True)
        raw_sapi_wav = out_wav.with_suffix(".sapi_tmp.wav")
        ps_script = (
            "Add-Type -AssemblyName System.Speech; "
            "$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            "$text = [Console]::In.ReadToEnd(); "
            f"$synth.SetOutputToWaveFile('{str(raw_sapi_wav).replace(chr(39), chr(39)*2)}'); "
            "$synth.Speak($text); "
            "$synth.Dispose();"
        )
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps_script],
            input=text,
            text=True,
            encoding="utf-8",
            capture_output=True,
            check=False,
        )
        if proc.returncode != 0 or not raw_sapi_wav.is_file():
            raise RuntimeError(f"Windows SAPI synthesis failed: {proc.stderr.strip()}")
        extract_mono_wav(raw_sapi_wav, out_wav, sample_rate=48000)
        raw_sapi_wav.unlink(missing_ok=True)
        return TTSResult(
            audio_path=out_wav,
            backend=self.name,
            duration_ms=probe_duration_ms(out_wav),
            voice=voice or "default",
        )


def os_is_windows() -> bool:
    import os

    return os.name == "nt"


def get_tts_backend(name: str = "auto") -> TTSBackend:
    """Resolve pluggable TTS backend by name."""
    key = name.lower().strip()
    adapters: list[TTSBackend] = [
        KokoroTTSAdapter(),
        EdgeTTSAdapter(),
        WindowsSAPITTSAdapter(),
    ]
    if key == "auto":
        for adapter in adapters:
            if adapter.is_available():
                return adapter
        raise RuntimeError("No TTS backend is currently available.")
    for adapter in adapters:
        if adapter.name == key:
            return adapter
    raise ValueError(f"Unknown TTS backend: {name}. Expected auto | kokoro | edge-tts | windows-sapi")
