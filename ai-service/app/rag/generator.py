from __future__ import annotations

import asyncio
import json
import random
import time
from dataclasses import dataclass
from typing import Any, Literal

from app.core.logging import get_logger
from app.llm.base import LLMClient, LLMMessage
from app.llm.errors import (
    LLMAuthError,
    LLMBadOutput,
    LLMNotConfigured,
    LLMQuotaExhausted,
    LLMRateLimited,
    LLMTimeout,
    LLMUnavailable,
)
from app.rag.evidence import EvidencePack
from app.rag.prompts import (
    PROMPT_VERSION_G1,
    PROMPT_VERSION_G2,
    build_extract_messages_g2,
    build_rag_messages_g1,
    build_write_messages_g2,
)
from app.rag.schemas import MatchExplanation, validate_explanation_citations

logger = get_logger("rag.generator")

ErrorCategory = Literal[
    "PROVIDER_RATE_LIMITED",
    "PROVIDER_QUOTA_EXHAUSTED",
    "PROVIDER_UNAVAILABLE",
    "REQUEST_TIMEOUT",
    "INVALID_MODEL_CONFIGURATION",
    "AUTHENTICATION_FAILURE",
    "OUTPUT_VALIDATION_FAILURE",
    "UNKNOWN_INTERNAL_ERROR",
]


@dataclass
class GenerationOutcome:
    explanation: MatchExplanation | None
    status: Literal["generated", "low_evidence", "generation_failed"]
    tokens_used: int
    latency_ms: int
    model: str
    prompt_version: str
    repaired: bool = False
    error: str | None = None
    error_category: ErrorCategory | None = None
    retryable: bool = True
    retry_after_s: float | None = None
    attempt_count: int = 1


def classify_generation_error(exc: Exception) -> tuple[ErrorCategory, bool, float | None]:
    """Map an exception to a structured error category, retryable flag, and optional retry_after."""
    if isinstance(exc, LLMQuotaExhausted):
        return "PROVIDER_QUOTA_EXHAUSTED", False, getattr(exc, "retry_after", None) or 300.0
    if isinstance(exc, LLMRateLimited):
        return "PROVIDER_RATE_LIMITED", True, getattr(exc, "retry_after", None) or 15.0
    if isinstance(exc, LLMTimeout):
        return "REQUEST_TIMEOUT", True, 5.0
    if isinstance(exc, LLMUnavailable):
        return "PROVIDER_UNAVAILABLE", True, 10.0
    if isinstance(exc, LLMAuthError):
        return "AUTHENTICATION_FAILURE", False, None
    if isinstance(exc, LLMNotConfigured):
        return "INVALID_MODEL_CONFIGURATION", False, None
    if isinstance(exc, (LLMBadOutput, ValueError, json.JSONDecodeError)):
        return "OUTPUT_VALIDATION_FAILURE", True, 5.0
    return "UNKNOWN_INTERNAL_ERROR", True, 10.0


def _parse_and_validate(raw_text: str, parsed_dict: dict[str, Any] | None, valid_ids: set[str]) -> MatchExplanation:
    data = parsed_dict if parsed_dict is not None else json.loads(raw_text)
    expl = MatchExplanation.model_validate(data)
    cit_errors = validate_explanation_citations(expl, valid_ids)
    if cit_errors:
        raise ValueError("; ".join(cit_errors))
    return expl


async def _call_with_transient_retry(
    llm: LLMClient,
    msgs: list[LLMMessage],
    *,
    temperature: float,
    max_tokens: int,
    json_schema: dict[str, Any] | None,
    timeout: float,
    max_attempts: int = 3,
):
    """Call LLM with bounded exponential backoff + jitter on transient errors only."""
    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            return await llm.generate(
                msgs,
                temperature=temperature,
                max_tokens=max_tokens,
                json_schema=json_schema,
                timeout=timeout,
            ), attempt
        except (LLMQuotaExhausted, LLMAuthError, LLMNotConfigured):
            raise
        except (LLMRateLimited, LLMTimeout, LLMUnavailable) as exc:
            last_exc = exc
            if attempt >= max_attempts:
                raise
            base_delay = getattr(exc, "retry_after", None) or (0.8 * (2 ** (attempt - 1)))
            delay = min(float(base_delay) + random.uniform(0.05, 0.35), 8.0)
            await asyncio.sleep(delay)
    assert last_exc is not None
    raise last_exc


async def generate_explanation(
    llm: LLMClient,
    problem_structure: dict[str, Any],
    pack: EvidencePack,
    *,
    variant: str = "g1",
    timeout: float = 25.0,
) -> GenerationOutcome:
    t0 = time.perf_counter()
    schema = MatchExplanation.model_json_schema()
    total_tokens = 0
    model_name = getattr(llm, "model", "unknown")
    prompt_ver = PROMPT_VERSION_G2 if variant == "g2" else PROMPT_VERSION_G1
    attempts = 1

    if not pack.evidence and not pack.facts:
        return GenerationOutcome(
            explanation=MatchExplanation(
                fit_summary="Insufficient profile evidence is available to evaluate this match.",
                claims=[],
                gaps=["No indexed publications, projects, or profile facts available."],
                suggested_role="none",
                insufficient_evidence=True,
            ),
            status="low_evidence",
            tokens_used=0,
            latency_ms=int((time.perf_counter() - t0) * 1000),
            model="none",
            prompt_version=prompt_ver,
            retryable=False,
        )

    try:
        if variant == "g2":
            ext_msgs = build_extract_messages_g2(problem_structure, pack.facts_block, pack.evidence_block)
            ext_res, a1 = await _call_with_transient_retry(
                llm, ext_msgs, temperature=0.0, max_tokens=450, json_schema=None, timeout=timeout * 0.6
            )
            attempts = a1
            total_tokens += ext_res.prompt_tokens + ext_res.completion_tokens
            model_name = ext_res.model
            ext_data = ext_res.parsed or json.loads(ext_res.text)
            extracted_list = ext_data.get("extracted", []) if isinstance(ext_data, dict) else []
            msgs = build_write_messages_g2(problem_structure, extracted_list)
        else:
            msgs = build_rag_messages_g1(problem_structure, pack.facts_block, pack.evidence_block)

        res, a2 = await _call_with_transient_retry(
            llm,
            msgs,
            temperature=0.0,
            max_tokens=900,
            json_schema=schema,
            timeout=timeout,
        )
        attempts = max(attempts, a2)
        total_tokens += res.prompt_tokens + res.completion_tokens
        model_name = res.model

        try:
            expl = _parse_and_validate(res.text, res.parsed, pack.valid_ids)
            status: Literal["generated", "low_evidence"] = "low_evidence" if expl.insufficient_evidence else "generated"
            return GenerationOutcome(
                explanation=expl,
                status=status,
                tokens_used=total_tokens,
                latency_ms=int((time.perf_counter() - t0) * 1000),
                model=model_name,
                prompt_version=prompt_ver,
                attempt_count=attempts,
            )
        except (ValueError, json.JSONDecodeError, LLMBadOutput) as first_err:
            # One bounded repair attempt ONLY for schema/citation/JSON errors
            repair_msgs = list(msgs) + [
                LLMMessage(role="assistant", content=res.text[:800]),
                LLMMessage(
                    role="user",
                    content=(
                        f"Your JSON failed validation: {first_err}. "
                        f"Valid evidence IDs are: {sorted(pack.valid_ids)}. "
                        "Return ONLY repaired valid MatchExplanation JSON."
                    ),
                ),
            ]
            rep_res, _ = await _call_with_transient_retry(
                llm,
                repair_msgs,
                temperature=0.0,
                max_tokens=900,
                json_schema=schema,
                timeout=max(8.0, timeout * 0.7),
                max_attempts=2,
            )
            total_tokens += rep_res.prompt_tokens + rep_res.completion_tokens
            expl = _parse_and_validate(rep_res.text, rep_res.parsed, pack.valid_ids)
            status = "low_evidence" if expl.insufficient_evidence else "generated"
            return GenerationOutcome(
                explanation=expl,
                status=status,
                tokens_used=total_tokens,
                latency_ms=int((time.perf_counter() - t0) * 1000),
                model=model_name,
                prompt_version=prompt_ver,
                repaired=True,
                attempt_count=attempts + 1,
            )

    except Exception as exc:
        err_cat, retryable, retry_after = classify_generation_error(exc)
        logger.warning(
            "rag_generation_failed",
            profile_id=pack.profile_id,
            error_category=err_cat,
            retryable=retryable,
            error=str(exc),
        )
        return GenerationOutcome(
            explanation=None,
            status="generation_failed",
            tokens_used=total_tokens,
            latency_ms=int((time.perf_counter() - t0) * 1000),
            model=model_name,
            prompt_version=prompt_ver,
            error=str(exc),
            error_category=err_cat,
            retryable=retryable,
            retry_after_s=retry_after,
            attempt_count=attempts,
        )
