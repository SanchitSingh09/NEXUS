"""Tests for intermittent explanation generation, bounded retries, quota exhaustion, and error classification."""

from __future__ import annotations

import asyncio
import json
from typing import Any

from app.llm.base import LLMClient, LLMMessage, LLMResult
from app.llm.errors import LLMQuotaExhausted, LLMRateLimited, LLMTimeout, LLMUnavailable
from app.rag.evidence import EvidenceItem, EvidencePack, FactItem
from app.rag.generator import generate_explanation


def _sample_pack(empty: bool = False) -> EvidencePack:
    if empty:
        return EvidencePack(
            profile_id="prof-empty",
            profile_type="researcher",
            profile_hash="h-empty",
            facts=[],
            evidence=[],
            valid_ids=set(),
            id_to_text={},
            facts_block="",
            evidence_block="",
            total_tokens=0,
        )
    ev = EvidenceItem(
        id="E1",
        chunk_id="c1",
        source_type="publication",
        source_id="pub-1",
        year=2024,
        display_label="Pub 2024: Accessible Bus Routing",
        text="Study on accessible low-floor transit routing for wheelchair commuters.",
        similarity=0.88,
    )
    fact = FactItem(id="F1", label="Affiliation", text="Professor at Urban Mobility Lab")
    return EvidencePack(
        profile_id="prof-1",
        profile_type="researcher",
        profile_hash="h-1",
        facts=[fact],
        evidence=[ev],
        valid_ids={"E1"},
        id_to_text={"E1": ev.text},
        facts_block="[F1] Affiliation: Professor at Urban Mobility Lab",
        evidence_block="[E1] Pub 2024: Study on accessible low-floor transit routing.",
        total_tokens=45,
    )


def _valid_payload() -> dict[str, Any]:
    return {
        "fit_summary": "Strong expertise in accessible transit routing.",
        "claims": [
            {
                "text": "Published research on accessible low-floor transit routing.",
                "evidence_ids": ["E1"],
                "claim_type": "relevant_experience",
                "strength": "strong",
            }
        ],
        "gaps": [],
        "suggested_role": "lead_researcher",
        "insufficient_evidence": False,
    }


class _SequenceLLM(LLMClient):
    model = "mock-gemini"

    def __init__(self, behaviors: list[Exception | dict[str, Any]]) -> None:
        self._behaviors = list(behaviors)
        self.calls = 0

    async def generate(self, messages: list[LLMMessage], **kwargs: Any) -> LLMResult:
        self.calls += 1
        item = self._behaviors.pop(0)
        if isinstance(item, Exception):
            raise item
        return LLMResult(
            text=json.dumps(item),
            parsed=item,
            prompt_tokens=50,
            completion_tokens=40,
            model=self.model,
        )

    async def health_check(self) -> tuple[bool, str | None]:
        return True, self.model


def test_transient_503_and_rate_limit_recover_via_bounded_retry() -> None:
    rate_err = LLMRateLimited("429 temporary burst")
    setattr(rate_err, "retry_after", 0.05)
    llm = _SequenceLLM(
        [
            LLMUnavailable("503 upstream busy"),
            rate_err,
            _valid_payload(),
        ]
    )
    out = asyncio.run(
        generate_explanation(
            llm,
            {"title": "Accessible Transit", "summary": "Improve wheelchair bus access"},
            _sample_pack(),
            timeout=10.0,
        )
    )
    assert out.status == "generated"
    assert out.explanation is not None
    assert out.attempt_count == 3
    assert llm.calls == 3


def test_quota_exhausted_short_circuits_without_retry() -> None:
    llm = _SequenceLLM([LLMQuotaExhausted("Daily quota exhausted")])
    out = asyncio.run(
        generate_explanation(
            llm,
            {"title": "Accessible Transit", "summary": "Improve wheelchair bus access"},
            _sample_pack(),
            timeout=10.0,
        )
    )
    assert out.status == "generation_failed"
    assert out.error_category == "PROVIDER_QUOTA_EXHAUSTED"
    assert out.retryable is False
    assert llm.calls == 1


def test_timeout_exhaustion_returns_retryable_request_timeout() -> None:
    llm = _SequenceLLM(
        [
            LLMTimeout("t1"),
            LLMTimeout("t2"),
            LLMTimeout("t3"),
        ]
    )
    out = asyncio.run(
        generate_explanation(
            llm,
            {"title": "Accessible Transit", "summary": "Improve wheelchair bus access"},
            _sample_pack(),
            timeout=10.0,
        )
    )
    assert out.status == "generation_failed"
    assert out.error_category == "REQUEST_TIMEOUT"
    assert out.retryable is True
    assert llm.calls == 3


def test_insufficient_evidence_returns_low_evidence_non_retryable() -> None:
    llm = _SequenceLLM([])
    out = asyncio.run(
        generate_explanation(
            llm,
            {"title": "Accessible Transit", "summary": "Improve wheelchair bus access"},
            _sample_pack(empty=True),
        )
    )
    assert out.status == "low_evidence"
    assert out.retryable is False
    assert llm.calls == 0
