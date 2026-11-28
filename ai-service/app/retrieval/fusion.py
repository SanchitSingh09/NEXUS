from dataclasses import dataclass, field
from typing import Any

import numpy as np


@dataclass
class FusedChunkHit:
    chunk_id: str
    fused_score: float
    semantic_rank: int | None = None
    semantic_score: float | None = None
    bm25_rank: int | None = None
    bm25_score: float | None = None
    bm25_terms: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


def rrf_fuse(
    ranked_lists: list[list[tuple[str, float, dict[str, Any], list[str]]]],
    k: int = 60,
    is_semantic: list[bool] | None = None,
) -> list[FusedChunkHit]:
    """Reciprocal Rank Fusion over one or more ranked lists of (chunk_id, score, metadata, matched_terms)."""
    by_id: dict[str, FusedChunkHit] = {}
    sem_flags = is_semantic or [i == 0 for i in range(len(ranked_lists))]

    for list_idx, rlist in enumerate(ranked_lists):
        for rank_0, (cid, sc, meta, terms) in enumerate(rlist):
            rank_1 = rank_0 + 1
            rrf_contrib = 1.0 / (k + rank_1)
            if cid not in by_id:
                by_id[cid] = FusedChunkHit(chunk_id=cid, fused_score=0.0, metadata=meta)
            entry = by_id[cid]
            entry.fused_score += rrf_contrib
            if sem_flags[list_idx]:
                if entry.semantic_rank is None or rank_1 < entry.semantic_rank:
                    entry.semantic_rank = rank_1
                    entry.semantic_score = sc
            else:
                if entry.bm25_rank is None or rank_1 < entry.bm25_rank:
                    entry.bm25_rank = rank_1
                    entry.bm25_score = sc
                for t in terms:
                    if t not in entry.bm25_terms:
                        entry.bm25_terms.append(t)

    out = list(by_id.values())
    out.sort(key=lambda h: (-h.fused_score, h.chunk_id))
    return out


def weighted_fuse(
    semantic_list: list[tuple[str, float, dict[str, Any]]],
    bm25_list: list[tuple[str, float, dict[str, Any], list[str]]],
    alpha: float = 0.65,
) -> list[FusedChunkHit]:
    def minmax(vals: list[float]) -> list[float]:
        if not vals:
            return []
        lo, hi = min(vals), max(vals)
        if hi <= lo:
            return [1.0 for _ in vals]
        return [(v - lo) / (hi - lo) for v in vals]

    sem_norm = minmax([x[1] for x in semantic_list])
    bm_norm = minmax([x[1] for x in bm25_list])

    by_id: dict[str, FusedChunkHit] = {}
    for rank_0, ((cid, sc, meta), nsc) in enumerate(zip(semantic_list, sem_norm)):
        by_id[cid] = FusedChunkHit(
            chunk_id=cid,
            fused_score=alpha * nsc,
            semantic_rank=rank_0 + 1,
            semantic_score=sc,
            metadata=meta,
        )
    for rank_0, ((cid, sc, meta, terms), nsc) in enumerate(zip(bm25_list, bm_norm)):
        if cid not in by_id:
            by_id[cid] = FusedChunkHit(chunk_id=cid, fused_score=0.0, metadata=meta)
        entry = by_id[cid]
        entry.fused_score += (1.0 - alpha) * nsc
        entry.bm25_rank = rank_0 + 1
        entry.bm25_score = sc
        entry.bm25_terms = terms

    out = list(by_id.values())
    out.sort(key=lambda h: (-h.fused_score, h.chunk_id))
    return out


def build_problem_queries(problem_row: dict[str, Any]) -> list[str]:
    q1 = f"{problem_row.get('title', '')}. {problem_row.get('description', '')[:600]}".strip()
    structured = problem_row.get("structured") or {}
    ai_sug = structured.get("ai_suggestion") if isinstance(structured, dict) else {}
    if not isinstance(ai_sug, dict):
        ai_sug = {}

    skills = ai_sug.get("required_skills") or []
    queries = [q1]
    if skills:
        queries.append("Required skills: " + ", ".join(skills))
    outcome = ai_sug.get("desired_outcome")
    stakeholders = problem_row.get("stakeholders") or ai_sug.get("stakeholders") or []
    if outcome or stakeholders:
        queries.append(f"{outcome or ''} Stakeholders: {', '.join(stakeholders)}".strip())
    return [q for q in queries if q]


@dataclass
class ProfileSearchResult:
    profile_id: str
    profile_type: str
    score: float
    low_evidence: bool
    supporting_chunks: list[FusedChunkHit]
    matched_keywords: list[str]


def aggregate_profiles(
    chunk_hits: list[FusedChunkHit],
    chunk_vectors: dict[str, np.ndarray] | None = None,
    bonus: float = 0.004,
    min_chunks: int = 2,
    sim_floor: float = 0.45,
) -> list[ProfileSearchResult]:
    """Group chunk hits by profile with diversity deduplication (sim < 0.9)."""
    grouped: dict[str, list[FusedChunkHit]] = {}
    for hit in chunk_hits:
        pid = hit.metadata.get("profile_id")
        if not pid:
            continue
        grouped.setdefault(pid, []).append(hit)

    results: list[ProfileSearchResult] = []
    for pid, hits in grouped.items():
        hits.sort(key=lambda h: (-h.fused_score, h.chunk_id))
        diverse_support: list[FusedChunkHit] = []
        diverse_vecs: list[np.ndarray] = []

        for h in hits:
            if chunk_vectors and h.chunk_id in chunk_vectors and diverse_vecs:
                v = chunk_vectors[h.chunk_id]
                max_sim = max(float(np.dot(v, dv)) for dv in diverse_vecs)
                if max_sim >= 0.90:
                    continue
            diverse_support.append(h)
            if chunk_vectors and h.chunk_id in chunk_vectors:
                diverse_vecs.append(chunk_vectors[h.chunk_id])
            if len(diverse_support) >= 4:
                break

        best = hits[0]
        extra = max(0, len(diverse_support) - 1)
        profile_score = best.fused_score + bonus * min(extra, 3)

        best_sem = best.semantic_score if best.semantic_score is not None else 1.0
        low_evidence = len(diverse_support) < min_chunks or best_sem < sim_floor

        kws: list[str] = []
        for h in diverse_support[:3]:
            for t in h.bm25_terms:
                if t not in kws:
                    kws.append(t)

        results.append(
            ProfileSearchResult(
                profile_id=pid,
                profile_type=str(best.metadata.get("profile_type", "researcher")),
                score=round(profile_score, 6),
                low_evidence=low_evidence,
                supporting_chunks=diverse_support[:3],
                matched_keywords=kws,
            )
        )

    results.sort(key=lambda r: (-r.score, r.profile_id))
    return results
