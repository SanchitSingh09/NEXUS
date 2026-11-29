"""Multi-Dimensional Semantic Challenge Similarity & Relationship Comparison Service."""
from __future__ import annotations

import copy
import hashlib
import time
from typing import Any

import numpy as np
from pydantic import BaseModel, Field

from app.llm.base import LLMMessage
from app.llm.errors import LLMNotConfigured
from app.llm.factory import get_llm_client
from app.retrieval.indexer import index_manager
from app.schemas.similarity import (
    SIMILARITY_COMPARISON_VERSION,
    ChallengeCandidateInput,
    ChallengeRelationshipMatch,
    ChallengeSimilarityRequest,
    ChallengeSimilarityResponse,
    ComparisonFieldRow,
    RelationshipExplanation,
    RelationshipType,
)

_SIMILARITY_CACHE: dict[tuple[str, str, str], ChallengeSimilarityResponse] = {}
_PAIR_LLM_CACHE: dict[tuple[str, str, str, str], dict[str, Any]] = {}


class _LLMComparisonOutput(BaseModel):
    relationship_type: RelationshipType
    shared_problem: str | None = None
    shared_objectives: str | None = None
    important_differences: list[str] = Field(default_factory=list)
    facts_in_both: list[str] = Field(default_factory=list)
    uncertain_interpretations: list[str] = Field(default_factory=list)
    reason: str = ""


def _jaccard(a: list[str] | list[int], b: list[str] | list[int]) -> tuple[float, list[str]]:
    sa = {str(x).strip().lower(): str(x).strip() for x in a if str(x).strip()}
    sb = {str(x).strip().lower(): str(x).strip() for x in b if str(x).strip()}
    if not sa or not sb:
        return 0.0, []
    inter = set(sa.keys()) & set(sb.keys())
    union = set(sa.keys()) | set(sb.keys())
    return len(inter) / max(1, len(union)), [sa[k] for k in sorted(inter)]


def _norm_str(s: str | None) -> str:
    return (s or "").strip()


def _compare_field(dim: str, src: str | None, tgt: str | None) -> ComparisonFieldRow:
    s = _norm_str(src)
    t = _norm_str(tgt)
    if not s and not t:
        return ComparisonFieldRow(dimension=dim, source_value="Not specified", target_value="Not specified", status="not_specified")
    if not s or not t:
        return ComparisonFieldRow(
            dimension=dim,
            source_value=s or "Not specified",
            target_value=t or "Not specified",
            status="insufficient_evidence",
        )
    if s.lower() == t.lower() or s.lower() in t.lower() or t.lower() in s.lower():
        return ComparisonFieldRow(dimension=dim, source_value=s, target_value=t, status="shared")
    return ComparisonFieldRow(dimension=dim, source_value=s, target_value=t, status="different")


def _classify_relationship(
    sem_sim: float,
    domain_match: bool,
    geo_diff: bool,
    skill_jaccard: float,
    src_words: int,
    tgt_words: int,
) -> RelationshipType:
    if src_words < 12 or tgt_words < 12:
        return "insufficient_evidence"
    if sem_sim >= 0.86 and not geo_diff:
        return "potential_duplicate"
    if sem_sim >= 0.74:
        return "closely_related"
    if sem_sim >= 0.62:
        return "complementary" if (skill_jaccard < 0.45 or not domain_match) else "closely_related"
    if sem_sim >= 0.50 or (sem_sim >= 0.44 and (domain_match or skill_jaccard >= 0.25)):
        return "broadly_associated"
    return "unrelated"


def _build_comparison_rows(req: ChallengeSimilarityRequest, cand: ChallengeCandidateInput) -> list[ComparisonFieldRow]:
    rows = [
        _compare_field("Domain", req.domain, cand.domain),
        _compare_field("Subdomain", req.subdomain, cand.subdomain),
        _compare_field("Geography", req.geography, cand.geography),
        _compare_field("Stakeholders", ", ".join(req.stakeholders), ", ".join(cand.stakeholders)),
        _compare_field("Required Skills", ", ".join(req.required_skills), ", ".join(cand.required_skills)),
        _compare_field(
            "SDGs",
            ", ".join(f"SDG {n}" for n in req.sdg_tags),
            ", ".join(f"SDG {n}" for n in cand.sdg_tags),
        ),
        _compare_field("Desired Outcome", req.desired_outcome, cand.desired_outcome),
    ]
    return rows


async def discover_similar_challenges(req: ChallengeSimilarityRequest) -> ChallengeSimilarityResponse:
    t0 = time.perf_counter()
    src_text = (req.canonical_text or req.description).strip()
    src_fp = hashlib.sha256(f"{req.title}\n{src_text}".encode("utf-8")).hexdigest()
    src_words = len(src_text.split())

    if src_words < 10:
        return ChallengeSimilarityResponse(
            source_fingerprint=src_fp,
            comparison_version=SIMILARITY_COMPARISON_VERSION,
            matches=[],
            insufficient_source_info=True,
            meta={"tokens_in": 0, "tokens_out": 0, "latency_ms": 1, "cache_hit": False},
        )

    cands = [c for c in req.candidates if c.problem_id != req.source_problem_id]
    if not cands:
        return ChallengeSimilarityResponse(
            source_fingerprint=src_fp,
            comparison_version=SIMILARITY_COMPARISON_VERSION,
            matches=[],
            insufficient_source_info=False,
            meta={"tokens_in": 0, "tokens_out": 0, "latency_ms": 1, "cache_hit": False},
        )

    cand_fp = hashlib.sha256(
        "|".join(sorted(f"{c.problem_id}:{len(c.description)}" for c in cands)).encode("utf-8")
    ).hexdigest()
    cache_key = (src_fp, cand_fp, SIMILARITY_COMPARISON_VERSION)
    if not req.force_reprocess and cache_key in _SIMILARITY_CACHE:
        cached = copy.deepcopy(_SIMILARITY_CACHE[cache_key])
        cached.meta["cache_hit"] = True
        return cached

    # Embed source + candidates in one batch using BAAI/bge-small-en-v1.5 (zero Gemini cost)
    src_vec = index_manager.embedder.embed_query(f"{req.title}. {src_text}")
    cand_texts = [f"{c.title}. {(c.canonical_text or c.description).strip()}" for c in cands]
    cand_vecs = index_manager.embedder.embed_passages(cand_texts)

    scored: list[tuple[float, float, ChallengeCandidateInput, RelationshipType, list[str], list[str]]] = []
    for cand, cvec in zip(cands, cand_vecs):
        sem_sim = float(np.dot(src_vec, cvec))
        domain_match = bool(req.domain and cand.domain and req.domain.strip().lower() == cand.domain.strip().lower())
        geo_diff = bool(
            req.geography
            and cand.geography
            and req.geography.strip().lower() != cand.geography.strip().lower()
            and req.geography.strip().lower() not in cand.geography.strip().lower()
            and cand.geography.strip().lower() not in req.geography.strip().lower()
        )
        skill_j, common_skills = _jaccard(req.required_skills, cand.required_skills)
        stake_j, common_stake = _jaccard(req.stakeholders, cand.stakeholders)
        sdg_j, _ = _jaccard(req.sdg_tags, cand.sdg_tags)

        rel_type = _classify_relationship(
            sem_sim=sem_sim,
            domain_match=domain_match,
            geo_diff=geo_diff,
            skill_jaccard=skill_j,
            src_words=src_words,
            tgt_words=len((cand.canonical_text or cand.description).split()),
        )
        if rel_type == "unrelated":
            continue

        # Weighted multi-dimensional ranking score (internal only; never displayed as arbitrary %)
        weighted = (
            0.55 * sem_sim
            + 0.15 * (1.0 if domain_match else 0.0)
            + 0.15 * skill_j
            + 0.10 * stake_j
            + 0.05 * sdg_j
        )
        scored.append((weighted, sem_sim, cand, rel_type, common_skills, common_stake))

    scored.sort(key=lambda x: -x[0])
    top_scored = scored[: req.max_results]

    tokens_in = 0
    tokens_out = 0
    llm_client = None
    if req.use_llm_comparison:
        try:
            llm_client = get_llm_client()
        except LLMNotConfigured:
            llm_client = None

    matches: list[ChallengeRelationshipMatch] = []
    for idx, (_weighted, sem_sim, cand, rel_type, common_skills, common_stake) in enumerate(top_scored):
        rows = _build_comparison_rows(req, cand)
        differences = [
            f"{r.dimension}: '{r.source_value}' vs '{r.target_value}'" for r in rows if r.status == "different"
        ]
        missing = [
            f"{r.dimension} not specified in one or both challenges"
            for r in rows
            if r.status in ("not_specified", "insufficient_evidence")
        ]
        contextual_sims = [f"Shared {r.dimension.lower()}: {r.source_value}" for r in rows if r.status == "shared"]

        explanation = RelationshipExplanation(
            shared_problem=f"Both challenges show semantic alignment around {cand.domain or 'a shared societal issue'}."
            if rel_type in ("potential_duplicate", "closely_related", "complementary")
            else None,
            common_stakeholders=common_stake,
            common_research_areas=common_skills,
            contextual_similarities=contextual_sims,
            important_differences=differences,
            missing_information=missing[:4],
            reason=(
                f"Identified as {rel_type.replace('_', ' ')} via multi-dimensional semantic and structural comparison."
            ),
            facts_in_both=contextual_sims,
        )
        method = "hybrid_semantic_structured"

        # Optional cached Gemini refinement ONLY for top <= 2 strong candidates
        if llm_client is not None and idx < 2 and rel_type in ("potential_duplicate", "closely_related", "complementary"):
            model_id = getattr(llm_client, "model", "gemini")
            tgt_fp = hashlib.sha256(f"{cand.title}\n{cand.description}".encode("utf-8")).hexdigest()
            pair_key = (src_fp, tgt_fp, SIMILARITY_COMPARISON_VERSION, model_id)
            if pair_key in _PAIR_LLM_CACHE:
                llm_data = _PAIR_LLM_CACHE[pair_key]
                rel_type = llm_data["relationship_type"]
                explanation.shared_problem = llm_data.get("shared_problem") or explanation.shared_problem
                explanation.shared_objectives = llm_data.get("shared_objectives")
                if llm_data.get("important_differences"):
                    explanation.important_differences = llm_data["important_differences"]
                explanation.facts_in_both = llm_data.get("facts_in_both") or explanation.facts_in_both
                explanation.uncertain_interpretations = llm_data.get("uncertain_interpretations") or []
                explanation.reason = llm_data.get("reason") or explanation.reason
                method = "hybrid_semantic+gemini"
            else:
                prompt = f"""Compare these two societal challenges and classify their relationship accurately.
Distinguish carefully between `potential_duplicate` (same core problem, context, objective) vs `closely_related` (similar problem, different geography/population/objective) vs `complementary` (interconnected aspects suitable for collaboration) vs `broadly_associated` vs `insufficient_evidence`.
Never invent facts, locations, or statistics not present in the descriptions.

Challenge A:
Title: {req.title}
Description: {src_text[:2500]}

Challenge B:
Title: {cand.title}
Description: {(cand.canonical_text or cand.description)[:2500]}"""
                try:
                    res = await llm_client.generate(
                        messages=[LLMMessage(role="user", content=prompt)],
                        json_schema=_LLMComparisonOutput.model_json_schema(),
                        temperature=0.0,
                        max_tokens=1024,
                        timeout=30.0,
                    )
                    tokens_in += res.prompt_tokens
                    tokens_out += res.completion_tokens
                    parsed = _LLMComparisonOutput.model_validate(res.parsed or {})
                    _PAIR_LLM_CACHE[pair_key] = parsed.model_dump()
                    rel_type = parsed.relationship_type
                    explanation.shared_problem = parsed.shared_problem or explanation.shared_problem
                    explanation.shared_objectives = parsed.shared_objectives
                    if parsed.important_differences:
                        explanation.important_differences = parsed.important_differences
                    explanation.facts_in_both = parsed.facts_in_both or explanation.facts_in_both
                    explanation.uncertain_interpretations = parsed.uncertain_interpretations
                    explanation.reason = parsed.reason or explanation.reason
                    method = "hybrid_semantic+gemini"
                except Exception:
                    # Preserve deterministic semantic+structured match on any Gemini error/quota limit
                    pass

        matches.append(
            ChallengeRelationshipMatch(
                target_problem_id=cand.problem_id,
                title=cand.title,
                short_description=cand.description[:260] + ("..." if len(cand.description) > 260 else ""),
                domain=cand.domain,
                geography=cand.geography,
                visibility=cand.visibility,
                created_at=cand.created_at,
                is_demonstration=cand.is_demonstration,
                relationship_type=rel_type,
                discovery_method=method,
                explanation=explanation,
                comparison_rows=rows,
            )
        )

    out = ChallengeSimilarityResponse(
        source_fingerprint=src_fp,
        comparison_version=SIMILARITY_COMPARISON_VERSION,
        matches=matches,
        insufficient_source_info=False,
        meta={
            "candidates_evaluated": len(cands),
            "tokens_in": tokens_in,
            "tokens_out": tokens_out,
            "latency_ms": max(1, int((time.perf_counter() - t0) * 1000)),
            "cache_hit": False,
        },
    )
    _SIMILARITY_CACHE[cache_key] = copy.deepcopy(out)
    return out
