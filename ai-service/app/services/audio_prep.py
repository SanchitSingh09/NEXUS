"""Audio validation, metadata extraction, silence detection, and safe preprocessing."""
from __future__ import annotations

import audioop
import io
import wave
from dataclasses import dataclass, field

import mutagen

from app.services.audio_config import get_audio_limits


@dataclass
class AudioPrepResult:
    ok: bool
    processed_bytes: bytes = b""
    mime_type: str = ""
    duration_seconds: float | None = None
    sample_rate: int | None = None
    channels: int | None = None
    is_silent: bool = False
    estimated_audio_tokens: int = 0
    warnings: list[str] = field(default_factory=list)
    error_code: str | None = None
    error_message: str | None = None


def _normalize_mime(mime_type: str, filename: str) -> str:
    m = mime_type.split(";")[0].strip().lower()
    mapping = {
        "audio/x-wav": "audio/wav",
        "audio/wave": "audio/wav",
        "audio/mp3": "audio/mpeg",
        "audio/x-m4a": "audio/mp4",
        "audio/x-flac": "audio/flac",
        "audio/x-aiff": "audio/aiff",
        "video/webm": "audio/webm",
    }
    if m in mapping:
        return mapping[m]
    if m in ("audio/wav", "audio/mpeg", "audio/ogg", "audio/webm", "audio/mp4", "audio/flac", "audio/aac", "audio/aiff"):
        return m
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    ext_map = {
        "wav": "audio/wav",
        "mp3": "audio/mpeg",
        "ogg": "audio/ogg",
        "webm": "audio/webm",
        "m4a": "audio/mp4",
        "flac": "audio/flac",
        "aac": "audio/aac",
        "aiff": "audio/aiff",
    }
    return ext_map.get(ext, m)


def _trim_wav_silence(raw_bytes: bytes, silence_rms_threshold: int = 35) -> tuple[bytes, float, int, int, bool, list[str]]:
    """Inspect PCM WAV, detect full silence, and trim >1.5s leading/trailing silence into a separate copy."""
    warnings: list[str] = []
    with wave.open(io.BytesIO(raw_bytes), "rb") as wf:
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        framerate = wf.getframerate()
        nframes = wf.getnframes()
        frames = wf.readframes(nframes)

    if framerate <= 0 or nframes == 0:
        return raw_bytes, 0.0, framerate, channels, True, ["Audio recording has zero frames."]

    duration = nframes / float(framerate)
    if sampwidth not in (1, 2, 3, 4):
        return raw_bytes, duration, framerate, channels, False, warnings

    overall_rms = audioop.rms(frames, sampwidth)
    if overall_rms < silence_rms_threshold:
        return raw_bytes, duration, framerate, channels, True, [
            "Recording appears completely silent or microphone input level was near zero."
        ]

    # Trim leading/trailing silence in 250ms chunks if > 1.5s
    chunk_frames = max(1, int(framerate * 0.25))
    frame_bytes = channels * sampwidth
    chunk_byte_len = chunk_frames * frame_bytes
    total_chunks = max(1, len(frames) // chunk_byte_len)

    if total_chunks > 10:
        first_active = 0
        while first_active < total_chunks:
            seg = frames[first_active * chunk_byte_len : (first_active + 1) * chunk_byte_len]
            if audioop.rms(seg, sampwidth) >= silence_rms_threshold:
                break
            first_active += 1

        last_active = total_chunks - 1
        while last_active > first_active:
            seg = frames[last_active * chunk_byte_len : (last_active + 1) * chunk_byte_len]
            if audioop.rms(seg, sampwidth) >= silence_rms_threshold:
                break
            last_active -= 1

        # Keep 0.5s (2 chunks) padding around speech
        trim_start = max(0, first_active - 2)
        trim_end = min(total_chunks, last_active + 3)
        if trim_start > 4 or (total_chunks - trim_end) > 4:
            trimmed_frames = frames[trim_start * chunk_byte_len : trim_end * chunk_byte_len]
            out_buf = io.BytesIO()
            with wave.open(out_buf, "wb") as out_wf:
                out_wf.setnchannels(channels)
                out_wf.setsampwidth(sampwidth)
                out_wf.setframerate(framerate)
                out_wf.writeframes(trimmed_frames)
            new_dur = (len(trimmed_frames) // frame_bytes) / float(framerate)
            warnings.append(f"Trimmed excessive leading/trailing silence ({duration:.1f}s -> {new_dur:.1f}s) for processing copy.")
            return out_buf.getvalue(), new_dur, framerate, channels, False, warnings

    return raw_bytes, duration, framerate, channels, False, warnings


def inspect_and_prepare_audio(raw_bytes: bytes, mime_type: str, filename: str) -> AudioPrepResult:
    """Validate audio file, extract metadata, detect silence, and enforce duration/size limits."""
    limits = get_audio_limits()
    if not raw_bytes:
        return AudioPrepResult(ok=False, error_code="EMPTY_AUDIO", error_message="Audio recording is empty.")
    if len(raw_bytes) > limits["max_file_bytes"]:
        return AudioPrepResult(
            ok=False,
            error_code="FILE_TOO_LARGE",
            error_message=f"Audio exceeds maximum allowed size ({limits['max_file_bytes'] // (1024 * 1024)} MB).",
        )

    norm_mime = _normalize_mime(mime_type, filename)
    duration: float | None = None
    sample_rate: int | None = None
    channels: int | None = None
    warnings: list[str] = []
    processed_bytes = raw_bytes
    is_silent = False

    if norm_mime == "audio/wav":
        try:
            processed_bytes, duration, sample_rate, channels, is_silent, wav_warnings = _trim_wav_silence(raw_bytes)
            warnings.extend(wav_warnings)
        except wave.Error as exc:
            return AudioPrepResult(
                ok=False,
                error_code="CORRUPTED_AUDIO",
                error_message=f"WAV file is corrupted or unreadable: {exc}",
            )
    else:
        # Use mutagen for MP3/OGG/FLAC/M4A/AAC/AIFF; WebM/Opus may not be parsed by mutagen
        try:
            audio_info = mutagen.File(io.BytesIO(raw_bytes))
            if audio_info is not None and getattr(audio_info, "info", None) is not None:
                info = audio_info.info
                duration = float(getattr(info, "length", 0) or 0) or None
                sample_rate = int(getattr(info, "sample_rate", 0) or 0) or None
                channels = int(getattr(info, "channels", 0) or 0) or None
        except Exception:
            if norm_mime not in ("audio/webm", "audio/aac"):
                return AudioPrepResult(
                    ok=False,
                    error_code="CORRUPTED_AUDIO",
                    error_message="Audio file could not be decoded or its container header is corrupted.",
                )

    if duration is not None and duration <= 0.1:
        return AudioPrepResult(
            ok=False,
            error_code="EMPTY_AUDIO",
            error_message="Audio recording is too short or contains no playable duration.",
        )

    if duration is not None and duration > limits["max_audio_seconds"]:
        return AudioPrepResult(
            ok=False,
            error_code="AUDIO_TOO_LONG",
            error_message=f"Recording duration ({duration:.0f}s) exceeds maximum allowed {limits['max_audio_seconds']}s.",
        )

    est_tokens = int(round((duration or 10.0) * limits["estimated_tokens_per_second"]))
    return AudioPrepResult(
        ok=True,
        processed_bytes=processed_bytes,
        mime_type=norm_mime,
        duration_seconds=round(duration, 2) if duration is not None else None,
        sample_rate=sample_rate,
        channels=channels,
        is_silent=is_silent,
        estimated_audio_tokens=est_tokens,
        warnings=warnings,
    )
