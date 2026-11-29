"""FastAPI router for Phase 4 Voice Recording & Speech Transcription."""
from __future__ import annotations

import base64
import copy
import hashlib
import time

from fastapi import APIRouter, Depends

from app.core.errors import AIServiceError
from app.core.security import verify_service_token
from app.llm.base import LLMMessage
from app.llm.errors import (
    LLMAuthError,
    LLMBadOutput,
    LLMNotConfigured,
    LLMQuotaExhausted,
    LLMRateLimited,
    LLMTimeout,
    LLMUnavailable,
)
from app.llm.factory import get_llm_client
from app.llm.gemini import GeminiLLMClient
from app.schemas.audio import (
    AudioImproveRequest,
    AudioImproveResponse,
    AudioProcessRequest,
    AudioProcessResponse,
    AudioTranscriptionResult,
)
from app.services.audio_config import AUDIO_TRANSCRIPTION_VERSION
from app.services.audio_prep import inspect_and_prepare_audio

router = APIRouter(prefix="/ai/v1/submissions", tags=["submissions-audio"])

_AUDIO_CACHE: dict[tuple[str, str, str], AudioProcessResponse] = {}


@router.post(
    "/transcribe-audio",
    response_model=AudioProcessResponse,
    dependencies=[Depends(verify_service_token)],
)
async def transcribe_audio(payload: AudioProcessRequest) -> AudioProcessResponse:
    t0 = time.perf_counter()
    raw_bytes = base64.b64decode(payload.audio_base64)
    sha = payload.sha256 or hashlib.sha256(raw_bytes).hexdigest()

    prep = inspect_and_prepare_audio(raw_bytes, payload.mime_type, payload.filename)
    if not prep.ok:
        raise AIServiceError(
            status_code=400,
            code=prep.error_code or "INVALID_AUDIO",
            message=prep.error_message or "Uploaded audio could not be validated.",
        )

    try:
        client = get_llm_client()
    except LLMNotConfigured as exc:
        raise AIServiceError(
            status_code=503,
            code="AI_NOT_CONFIGURED",
            message=str(exc),
        )

    if not isinstance(client, GeminiLLMClient):
        raise AIServiceError(
            status_code=503,
            code="AUDIO_PROVIDER_UNSUPPORTED",
            message="Configured LLM provider does not support native audio transcription; Gemini is required.",
        )

    model_id = client.model
    cache_key = (sha, AUDIO_TRANSCRIPTION_VERSION, model_id)
    if not payload.force_reprocess and cache_key in _AUDIO_CACHE:
        cached = copy.deepcopy(_AUDIO_CACHE[cache_key])
        cached.meta["cache_hit"] = True
        return cached

    if prep.is_silent:
        res_silent = AudioTranscriptionResult(
            transcription_status="silent_audio",
            asset_id=payload.asset_id,
            language_code="unknown",
            language_name="Unknown",
            verbatim_transcript="",
            readable_transcript="",
            audio_quality_warnings=prep.warnings,
            processing_warnings=["No speech energy detected; Gemini API call skipped to preserve quota."],
        )
        return AudioProcessResponse(
            submission_id=payload.submission_id,
            asset_id=payload.asset_id,
            transcription_version=AUDIO_TRANSCRIPTION_VERSION,
            duration_seconds=prep.duration_seconds,
            sample_rate=prep.sample_rate,
            channels=prep.channels,
            estimated_audio_tokens=0,
            transcription=res_silent,
            meta={"model": model_id, "tokens_in": 0, "tokens_out": 0, "latency_ms": 1, "cache_hit": False},
        )

    system_instruction = (
        "You are NEXUS Match's speech transcription engine. "
        "Transcribe the spoken audio accurately in its ORIGINAL spoken language (do NOT translate to English unless spoken in English). "
        "This is NOT a summarization task. Preserve the speaker's actual words, technical terms, numbers, and meaning. "
        "Provide both `verbatim_transcript` (exact spoken words including repetitions/pauses) and `readable_transcript` "
        "(ordinary punctuation and paragraph breaks without altering meaning or adding unstated facts). "
        "Mark uncertain words as [UNCERTAIN: guess] and unintelligible speech as [UNINTELLIGIBLE]. "
        "Only include `speaker_label` (neutral 'Speaker 1', 'Speaker 2') if multiple distinct speakers are heard. "
        "Do NOT fabricate timestamps or guess missing words."
    )
    user_prompt = (
        f"Transcribe audio asset_id='{payload.asset_id}' (filename='{payload.filename}', mime='{prep.mime_type}'). "
        "Return strict JSON matching the schema."
    )

    try:
        llm_res = await client.generate_audio(
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            audio_bytes=prep.processed_bytes,
            mime_type=prep.mime_type,
            temperature=0.0,
            max_tokens=4096,
            json_schema=AudioTranscriptionResult.model_json_schema(),
            timeout=60.0,
        )
        parsed = AudioTranscriptionResult.model_validate(llm_res.parsed or {})
        parsed.asset_id = payload.asset_id
        if prep.warnings:
            parsed.audio_quality_warnings = list(dict.fromkeys([*prep.warnings, *parsed.audio_quality_warnings]))

        latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
        response = AudioProcessResponse(
            submission_id=payload.submission_id,
            asset_id=payload.asset_id,
            transcription_version=AUDIO_TRANSCRIPTION_VERSION,
            duration_seconds=prep.duration_seconds,
            sample_rate=prep.sample_rate,
            channels=prep.channels,
            estimated_audio_tokens=prep.estimated_audio_tokens,
            transcription=parsed,
            meta={
                "model": model_id,
                "tokens_in": llm_res.prompt_tokens,
                "tokens_out": llm_res.completion_tokens,
                "latency_ms": latency_ms,
                "cache_hit": False,
            },
        )
        _AUDIO_CACHE[cache_key] = copy.deepcopy(response)
        return response
    except (LLMQuotaExhausted, LLMRateLimited) as exc:
        raise AIServiceError(
            status_code=429,
            code="AI_QUOTA_EXHAUSTED",
            message=f"Gemini free-tier quota reached: {exc}. Your audio recording has been preserved so you can retry later.",
        )
    except LLMAuthError as exc:
        raise AIServiceError(status_code=503, code="AI_AUTH_ERROR", message=str(exc))
    except (LLMTimeout, LLMUnavailable, LLMBadOutput, Exception) as exc:
        raise AIServiceError(
            status_code=503,
            code="AI_UNAVAILABLE",
            message=f"Audio transcription failed: {exc}. Your original recording has been preserved.",
        )


@router.post(
    "/improve-voice-description",
    response_model=AudioImproveResponse,
    dependencies=[Depends(verify_service_token)],
)
async def improve_voice_description(payload: AudioImproveRequest) -> AudioImproveResponse:
    """Optional user-requested organization of a conversational transcript without inventing facts."""
    try:
        client = get_llm_client()
    except LLMNotConfigured as exc:
        raise AIServiceError(status_code=503, code="AI_NOT_CONFIGURED", message=str(exc))

    prompt = (
        "Organize the following spoken challenge transcript into a clear, readable challenge description "
        "preserving ALL original facts, uncertainties, and language. "
        "Do NOT invent statistics, stakeholders, or claims not present in the transcript. "
        "Note any ambiguities in `uncertainty_notes`.\n\n"
        f"<transcript>\n{payload.transcript}\n</transcript>"
    )
    try:
        res = await client.generate(
            messages=[LLMMessage(role="user", content=prompt)],
            json_schema=AudioImproveResponse.model_json_schema(),
            temperature=0.1,
            max_tokens=2048,
            timeout=45.0,
        )
        parsed = AudioImproveResponse.model_validate(res.parsed or {})
        parsed.meta = {
            "model": getattr(client, "model", "gemini"),
            "tokens_in": res.prompt_tokens,
            "tokens_out": res.completion_tokens,
        }
        return parsed
    except (LLMQuotaExhausted, LLMRateLimited) as exc:
        raise AIServiceError(status_code=429, code="AI_QUOTA_EXHAUSTED", message=str(exc))
    except Exception as exc:
        raise AIServiceError(status_code=503, code="AI_UNAVAILABLE", message=str(exc))
