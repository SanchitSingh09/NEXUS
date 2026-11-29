"""Centralized configuration limits for Phase 4 voice and audio processing."""
from __future__ import annotations

import os


AUDIO_TRANSCRIPTION_VERSION = "4.0.0"


def get_audio_limits() -> dict[str, int]:
    return {
        "max_audio_seconds": max(15, int(os.getenv("SUBMISSION_MAX_AUDIO_SECONDS", "180"))),
        "max_audio_attachments": max(1, int(os.getenv("SUBMISSION_MAX_AUDIO_ATTACHMENTS", "3"))),
        "max_file_bytes": max(1024 * 1024, int(os.getenv("SUBMISSION_MAX_FILE_BYTES", str(15 * 1024 * 1024)))),
        "estimated_tokens_per_second": 32,
    }
