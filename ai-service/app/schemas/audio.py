"""Pydantic schemas for Phase 4 Voice Recording & Speech Transcription."""
from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class AudioTranscriptSegment(BaseModel):
    segment_id: str
    speaker_label: str | None = None
    time_range: str | None = None
    text: str
    uncertain: bool = False


class AudioTranscriptionResult(BaseModel):
    transcription_status: Literal["success", "partial", "silent_audio", "unintelligible", "failed"] = "success"
    asset_id: str = ""
    language_code: str = "en"
    language_name: str = "English"
    verbatim_transcript: str = ""
    readable_transcript: str = ""
    segments: list[AudioTranscriptSegment] = Field(default_factory=list)
    uncertain_segments: list[str] = Field(default_factory=list)
    unintelligible_segments: list[str] = Field(default_factory=list)
    audio_quality_warnings: list[str] = Field(default_factory=list)
    processing_warnings: list[str] = Field(default_factory=list)


class AudioProcessRequest(BaseModel):
    submission_id: str
    asset_id: str
    filename: str
    mime_type: str
    audio_base64: str
    sha256: str = ""
    force_reprocess: bool = False


class AudioProcessResponse(BaseModel):
    submission_id: str
    asset_id: str
    transcription_version: str
    duration_seconds: float | None = None
    sample_rate: int | None = None
    channels: int | None = None
    estimated_audio_tokens: int = 0
    transcription: AudioTranscriptionResult
    meta: dict = Field(default_factory=dict)


class AudioImproveRequest(BaseModel):
    transcript: str = Field(min_length=5, max_length=30000)
    language_code: str = "en"


class AudioImproveResponse(BaseModel):
    improved_description: str
    uncertainty_notes: list[str] = Field(default_factory=list)
    meta: dict = Field(default_factory=dict)
