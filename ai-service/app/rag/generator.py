from __future__ import annotations

import json
import time
from dataclasses import dataclass
from typing import Any, Literal

from app.core.logging import get_logger
from app.llm.base import LLMClient, LLMMessage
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


def _parse_and_validate(raw_text: str, parsed_dict: dict[str, Any] | None, valid_ids: set[str]) -> MatchExplanation:
    data = parsed_dict if parsed_dict is not None else json.loads(raw_text)
    expl = MatchExplanation.model_validate(data)
    cit_errors = validate_explanation_citations(expl, valid_ids)
    if cit_errors:
        raise ValueError("; ".join(cit_errors))
    return expl


async def generate_explanation(
    llm: LLMClient,
    problem_structure: dict[str, Any],
    pack: EvidencePack,
    *,
    variant: str = "g1",
    timeout: float = 15.0,
) -> GenerationOutcome:
    t0 = time.perf_counter()
    schema = MatchExplanation.model_json_schema()
    total_tokens = 0
    model_name = "unknown"
    prompt_ver = PROMPT_VERSION_G2 if variant == "g2" else PROMPT_VERSION_G1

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
        )

    try:
        if variant == "g2":
            ext_msgs = build_extract_messages_g2(problem_structure, pack.facts_block, pack.evidence_block)
            ext_res = await llm.generate(ext_msgs, temperature=0.0, max_tokens=300, timeout=timeout * 0.5)
            total_tokens += ext_res.prompt_tokens + ext_res.completion_tokens
            model_name = ext_res.model
            ext_data = ext_res.parsed or json.loads(ext_res.text)
            extracted_list = ext_data.get("extracted", []) if isinstance(ext_data, dict) else []
            msgs = build_write_messages_g2(problem_structure, extracted_list)
        else:
            msgs = build_rag_messages_g1(problem_structure, pack.facts_block, pack.evidence_block)

        res = await llm.generate(
            msgs,
            temperature=0.0,
            max_tokens=450,
            json_schema=schema,
            timeout=timeout,
        )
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
            )
        except Exception as first_err:
            # One repair attempt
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
            rep_res = await llm.generate(
                repair_msgs,
                temperature=0.0,
                max_tokens=450,
                json_schema=schema,
                timeout=max(2.0, timeout * 0.5),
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
            )

    except Exception as exc:
        logger.warning("rag_generation_failed", profile_id=pack.profile_id, error=str(exc))
        return GenerationOutcome(
            explanation=None,
            status="generation_failed",
            tokens_used=total_tokens,
            latency_ms=int((time.perf_counter() - t0) * 1000),
            model=model_name,
            prompt_version=prompt_ver,
            error=str(exc),
        )
