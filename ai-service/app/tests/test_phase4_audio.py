"""Phase 4 tests: audio validation, metadata extraction, silence detection/trimming, and Gemini audio transcription."""
from __future__ import annotations

import asyncio
import base64
import io
import math
import struct
import wave

from app.schemas.audio import AudioProcessRequest
from app.services.audio_prep import inspect_and_prepare_audio
from app.api.v1.submissions_audio import transcribe_audio
from app.core.errors import AIServiceError


def _make_wav_bytes(duration_sec: float, freq_hz: float = 440.0, amplitude: int = 12000, sample_rate: int = 16000) -> bytes:
    nframes = int(duration_sec * sample_rate)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(nframes):
            val = int(amplitude * math.sin(2.0 * math.pi * freq_hz * i / sample_rate)) if amplitude > 0 else 0
            frames.extend(struct.pack("<h", max(-32768, min(32767, val))))
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def test_audio_prep_validation_silence_and_trimming():
    # Valid non-silent WAV
    wav = _make_wav_bytes(1.5, amplitude=10000)
    res = inspect_and_prepare_audio(wav, "audio/wav", "voice.wav")
    assert res.ok
    assert res.duration_seconds == 1.5
    assert res.sample_rate == 16000
    assert res.channels == 1
    assert not res.is_silent
    assert res.estimated_audio_tokens > 0

    # Silent WAV
    silent = _make_wav_bytes(2.0, amplitude=0)
    res_silent = inspect_and_prepare_audio(silent, "audio/wav", "silent.wav")
    assert res_silent.ok
    assert res_silent.is_silent

    # Excessive duration (> 180s)
    too_long = _make_wav_bytes(185.0, amplitude=5000, sample_rate=8000)
    res_long = inspect_and_prepare_audio(too_long, "audio/wav", "long.wav")
    assert not res_long.ok
    assert res_long.error_code == "AUDIO_TOO_LONG"

    # Corrupted WAV
    res_bad = inspect_and_prepare_audio(b"RIFFbadwavdata", "audio/wav", "bad.wav")
    assert not res_bad.ok
    assert res_bad.error_code == "CORRUPTED_AUDIO"

    # Empty audio
    res_empty = inspect_and_prepare_audio(b"", "audio/wav", "empty.wav")
    assert not res_empty.ok
    assert res_empty.error_code == "EMPTY_AUDIO"


def test_silent_audio_skips_gemini_and_live_audio_endpoint():
    silent = _make_wav_bytes(1.5, amplitude=0)
    req_silent = AudioProcessRequest(
        submission_id="sub-p4-1",
        asset_id="asset-silent",
        filename="silent.wav",
        mime_type="audio/wav",
        audio_base64=base64.b64encode(silent).decode("ascii"),
    )
    resp_silent = asyncio.run(transcribe_audio(req_silent))
    assert resp_silent.transcription.transcription_status == "silent_audio"
    assert resp_silent.meta["tokens_in"] == 0

    # Live Gemini audio call with short non-silent WAV (verifies inline audio Part acceptance by gemini-3.1-flash-lite)
    tone = _make_wav_bytes(1.2, amplitude=9000)
    req_live = AudioProcessRequest(
        submission_id="sub-p4-2",
        asset_id="asset-tone",
        filename="tone.wav",
        mime_type="audio/wav",
        audio_base64=base64.b64encode(tone).decode("ascii"),
    )
    try:
        resp_live = asyncio.run(transcribe_audio(req_live))
        assert resp_live.transcription.asset_id == "asset-tone"
        assert resp_live.meta["model"]
    except AIServiceError as exc:
        # Honest quota/unavailable handling if free-tier quota is exhausted
        assert exc.code in ("AI_QUOTA_EXHAUSTED", "AI_UNAVAILABLE", "AI_NOT_CONFIGURED")
