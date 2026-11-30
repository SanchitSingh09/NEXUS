from __future__ import annotations

import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml

# Fairness guard: these attributes must NEVER be read or used in scoring
FORBIDDEN_SCORING_FEATURES: frozenset[str] = frozenset(
    {
        "institution_name",
        "institution",
        "institution_prestige",
        "prestige",
        "gender",
        "region",
        "country",
        "city",
        "h_index",
        "hindex",
    }
)

DEFAULT_SCORING_CONFIG: dict[str, Any] = {
    "version": "v2.0",
    "weights": {
        "research_expertise": 0.24,
        "publication_relevance": 0.22,
        "project_relevance": 0.14,
        "skill_overlap": 0.14,
        "experience_relevance": 0.10,
        "contextual_relevance": 0.06,
        "availability_fit": 0.05,
        "recency": 0.05,
    },
    "fit_thresholds": {
        "strong": 0.68,
        "good": 0.45,
    },
}


def load_scoring_config(path: str | Path | None = None) -> dict[str, Any]:
    if path is None:
        return DEFAULT_SCORING_CONFIG
    p = Path(path)
    if not p.exists():
        return DEFAULT_SCORING_CONFIG
    data = yaml.safe_load(p.read_text(encoding="utf-8")) or {}
    weights = data.get("weights", DEFAULT_SCORING_CONFIG["weights"])
    for k, w in weights.items():
        if k in FORBIDDEN_SCORING_FEATURES:
            raise ValueError(f"Forbidden feature in scoring config: {k}")
        if not (0.02 <= float(w) <= 0.60):
            raise ValueError(f"Weight {k}={w} out of interpretable bounds [0.02, 0.60]")
    return {
        "version": str(data.get("version", DEFAULT_SCORING_CONFIG["version"])),
        "weights": {k: float(v) for k, v in weights.items()},
        "fit_thresholds": data.get("fit_thresholds", DEFAULT_SCORING_CONFIG["fit_thresholds"]),
    }


def _tokens(text: str) -> set[str]:
    return {t for t in re.sub(r"[^a-z0-9\s-]", " ", text.lower()).split() if len(t) >= 3}


def compute_skill_overlap(required_skills: list[str], profile_skills: list[dict[str, Any]]) -> float:
    req = {s.strip().lower() for s in required_skills if s and s.strip()}
    if not req:
        return 0.5  # neutral when problem specifies no skills
    prof_weights: dict[str, float] = {}
    for ps in profile_skills:
        name = str(ps.get("canonical") or ps.get("name") or "").strip().lower()
        if not name:
            continue
        lvl = max(1, min(5, int(ps.get("level", 3))))
        prof_weights[name] = lvl / 5.0
    if not prof_weights:
        return 0.0
    intersection = sum(prof_weights[s] for s in req if s in prof_weights)
    union = len(req | set(prof_weights.keys()))
    if union == 0:
        return 0.0
    return round(min(1.0, intersection / max(1.0, len(req) * 0.8 + 0.2 * union)), 4)


def compute_availability_fit(availability: str | None, urgency: str | None) -> float:
    avail = (availability or "open").lower()
    urg = (urgency or "medium").lower()
    if avail == "open":
        return 1.0
    if avail == "limited":
        return 0.25 if urg in ("high", "critical") else 0.50
    return 0.0


def compute_recency(years: list[int], current_year: int | None = None) -> float:
    """Contextual recency: foundational work (>10y) retains 0.30 rather than dropping to 0."""
    if not years:
        return 0.45
    now_y = current_year or datetime.now(timezone.utc).year
    latest = max(years)
    age = max(0, now_y - latest)
    if age <= 2:
        return 1.0
    if age >= 10:
        return 0.3
    return round(1.0 - 0.7 * ((age - 2) / 8.0), 4)


def compute_research_expertise_score(
    cand: dict[str, Any],
    required_areas: list[str],
    rel_norm: float | None,
    sem_norm: float,
) -> float:
    p_row = cand.get("profile_row") or {}
    cand_areas = [
        *(p_row.get("research_areas") or []),
        *(p_row.get("secondary_research_areas") or []),
        *(p_row.get("research_methods") or []),
        *(p_row.get("specialisations") or []),
    ]
    base = (0.55 * rel_norm + 0.45 * sem_norm) if rel_norm is not None else sem_norm
    if not required_areas or not cand_areas:
        return round(base, 4)

    req_toks = _tokens(" ".join(required_areas))
    cand_toks = _tokens(" ".join(str(a) for a in cand_areas))
    if not req_toks or not cand_toks:
        return round(base, 4)
    overlap = len(req_toks & cand_toks) / max(1, len(req_toks))
    return round(min(1.0, 0.65 * base + 0.35 * overlap), 4)


def compute_publication_relevance(cand: dict[str, Any], sem_norm: float) -> tuple[float | None, int]:
    """Evaluate publication-level relevance without letting one paper dominate or penalizing experts."""
    chunks = cand.get("chunks") or []
    pub_scores = [
        max(0.0, min(1.0, float(ch.get("score", sem_norm))))
        for ch in chunks
        if (ch.get("metadata") or {}).get("source_type") == "publication"
    ]
    if not pub_scores:
        return None, 0
    pub_scores.sort(reverse=True)
    # Diminishing returns across top-3 publications so one paper doesn't dominate
    top = pub_scores[:3]
    agg = sum(s * (0.6 ** i) for i, s in enumerate(top)) / sum(0.6 ** i for i in range(len(top)))
    return round(min(1.0, agg), 4), len(pub_scores)


def compute_project_relevance(cand: dict[str, Any], sem_norm: float) -> tuple[float | None, int]:
    chunks = cand.get("chunks") or []
    proj_scores = [
        max(0.0, min(1.0, float(ch.get("score", sem_norm))))
        for ch in chunks
        if (ch.get("metadata") or {}).get("source_type") == "project"
    ]
    if not proj_scores:
        return None, 0
    proj_scores.sort(reverse=True)
    top = proj_scores[:2]
    agg = sum(top) / len(top)
    return round(min(1.0, agg), 4), len(proj_scores)


def compute_experience_relevance(cand: dict[str, Any], sem_norm: float, skill_ov: float) -> float | None:
    p_row = cand.get("profile_row") or {}
    profile_type = cand.get("profile_type", "researcher")
    years_exp = p_row.get("years_experience")
    has_work = bool(p_row.get("job_title") or p_row.get("industry_sector") or years_exp is not None)
    if profile_type == "researcher" and not has_work:
        return None
    exp_bonus = min(1.0, float(years_exp) / 15.0) if isinstance(years_exp, (int, float)) else 0.5
    return round(min(1.0, 0.45 * sem_norm + 0.35 * skill_ov + 0.20 * exp_bonus), 4)


def compute_evidence_coverage(
    cand: dict[str, Any],
    pub_count: int,
    proj_count: int,
) -> dict[str, Any]:
    """Separate evidence coverage from relevance so incomplete profiles are not conflated with weak fit."""
    p_row = cand.get("profile_row") or {}
    has_ext = bool(p_row.get("orcid") or (p_row.get("links") or {}).get("openalex_id"))
    total_items = pub_count + proj_count
    if total_items >= 3 and has_ext:
        tier = "Strong coverage"
    elif total_items >= 1 or has_ext:
        tier = "Moderate coverage"
    else:
        tier = "Limited coverage"
    return {
        "tier": tier,
        "supporting_publications_count": pub_count,
        "supporting_projects_count": proj_count,
        "has_external_identifier": has_ext,
    }


def fit_label(score: float, thresholds: dict[str, float] | None = None) -> str:
    th = thresholds or DEFAULT_SCORING_CONFIG["fit_thresholds"]
    if score >= float(th.get("strong", 0.68)):
        return "Strong"
    if score >= float(th.get("good", 0.45)):
        return "Good"
    return "Partial"


def score_candidates(
    candidates: list[dict[str, Any]],
    *,
    required_skills: list[str],
    required_areas: list[str] | None = None,
    urgency: str = "medium",
    config: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """
    Compute transparent, versioned [0,1] multi-dimensional score + score_breakdown.
    Evaluates candidate relevance deterministically without peer-set min-max distortion.
    Handles missing dimensions honestly as 'not_evaluated' (redistributing active weights)
    and never penalizes industry experts for lacking academic publications.
    """
    if not candidates:
        return []

    cfg = config or DEFAULT_SCORING_CONFIG
    base_weights: dict[str, float] = cfg["weights"]
    version = str(cfg.get("version", "v2.0"))
    thresholds = cfg.get("fit_thresholds", DEFAULT_SCORING_CONFIG["fit_thresholds"])

    scored: list[dict[str, Any]] = []
    for cand in candidates:
        raw_rerank = cand.get("rerank_score")
        rel_norm: float | None = (
            round(max(0.0, min(1.0, float(raw_rerank))), 4) if raw_rerank is not None else None
        )

        sem_norm = max(0.0, min(1.0, float(cand.get("semantic_score", 0.0))))
        skill_ov = compute_skill_overlap(required_skills, cand.get("profile_skills") or [])
        avail_fit = compute_availability_fit(cand.get("availability"), urgency)
        rec = compute_recency(cand.get("years") or [])

        # Backward compatibility if a v1.0 config is explicitly passed
        if "relevance" in base_weights and "research_expertise" not in base_weights:
            eff_rel = rel_norm if rel_norm is not None else sem_norm
            components = {
                "relevance": round(eff_rel, 4),
                "semantic": round(sem_norm, 4),
                "skill_overlap": round(skill_ov, 4),
                "availability_fit": round(avail_fit, 4),
                "recency": round(rec, 4),
            }
            final = round(max(0.0, min(1.0, sum(base_weights.get(k, 0.0) * v for k, v in components.items()))), 4)
            breakdown = {
                "weights_version": version,
                "weights": base_weights,
                "evaluated_weight_mass": 1.0,
                "components": components,
                "fit_label": fit_label(final, thresholds),
                "note": "Scores are a ranking aid, not a probability.",
            }
            scored.append({**cand, "final_score": final, "score_breakdown": breakdown})
            continue

        research_exp = compute_research_expertise_score(cand, required_areas or [], rel_norm, sem_norm)
        pub_rel, pub_count = compute_publication_relevance(cand, sem_norm)
        proj_rel, proj_count = compute_project_relevance(cand, sem_norm)
        exp_rel = compute_experience_relevance(cand, sem_norm, skill_ov)
        ctx_rel = round(0.5 * rel_norm + 0.5 * sem_norm, 4) if rel_norm is not None else round(sem_norm, 4)

        raw_dims: dict[str, float | None] = {
            "research_expertise": research_exp,
            "publication_relevance": pub_rel,
            "project_relevance": proj_rel,
            "skill_overlap": round(skill_ov, 4),
            "experience_relevance": exp_rel,
            "contextual_relevance": ctx_rel,
            "availability_fit": round(avail_fit, 4),
            "recency": round(rec, 4),
        }

        evaluated: dict[str, float] = {k: v for k, v in raw_dims.items() if v is not None}
        if rel_norm is not None:
            evaluated["relevance"] = rel_norm
        not_evaluated = [k for k, v in raw_dims.items() if v is None]
        if rel_norm is None:
            not_evaluated.append("relevance")

        # Normalize active weights so missing/not-applicable dimensions (e.g. publications for experts)
        # do not drag down the candidate's relevance score
        active_weight_sum = sum(base_weights.get(k, 0.0) for k in evaluated if k in base_weights)
        effective_weights = {
            k: round(base_weights.get(k, 0.0) / active_weight_sum, 4) if active_weight_sum > 0 else 0.0
            for k in evaluated
            if k in base_weights
        }

        final = sum(effective_weights[k] * evaluated[k] for k in effective_weights)
        final = round(max(0.0, min(1.0, final)), 4)

        evidence_cov = compute_evidence_coverage(cand, pub_count, proj_count)
        breakdown = {
            "weights_version": version,
            "weights": effective_weights,
            "evaluated_weight_mass": round(active_weight_sum, 4),
            "components": evaluated,
            "not_evaluated": not_evaluated,
            "evidence_coverage": evidence_cov,
            "fit_label": fit_label(final, thresholds),
            "note": "Scores are a multi-dimensional ranking aid, not a collaboration probability.",
        }
        scored.append({**cand, "final_score": final, "score_breakdown": breakdown})

    scored.sort(
        key=lambda x: (
            -x["final_score"],
            -x["score_breakdown"]["components"].get("research_expertise", x["score_breakdown"]["components"].get("relevance", 0.0)),
            x["profile_id"],
        )
    )
    return scored
