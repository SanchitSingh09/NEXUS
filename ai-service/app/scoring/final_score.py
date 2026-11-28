from __future__ import annotations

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
    "version": "v1.0",
    "weights": {
        "relevance": 0.50,
        "semantic": 0.20,
        "skill_overlap": 0.15,
        "availability_fit": 0.10,
        "recency": 0.05,
    },
    "fit_thresholds": {
        "strong": 0.72,
        "good": 0.48,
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
        "version": str(data.get("version", "v1.0")),
        "weights": {k: float(v) for k, v in weights.items()},
        "fit_thresholds": data.get("fit_thresholds", DEFAULT_SCORING_CONFIG["fit_thresholds"]),
    }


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
    if not years:
        return 0.3
    now_y = current_year or datetime.now(timezone.utc).year
    latest = max(years)
    age = max(0, now_y - latest)
    if age <= 2:
        return 1.0
    if age >= 10:
        return 0.3
    return round(1.0 - 0.7 * ((age - 2) / 8.0), 4)


def fit_label(score: float, thresholds: dict[str, float] | None = None) -> str:
    th = thresholds or DEFAULT_SCORING_CONFIG["fit_thresholds"]
    if score >= float(th.get("strong", 0.72)):
        return "Strong"
    if score >= float(th.get("good", 0.48)):
        return "Good"
    return "Partial"


def score_candidates(
    candidates: list[dict[str, Any]],
    *,
    required_skills: list[str],
    urgency: str = "medium",
    config: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Compute transparent [0,1] final score + score_breakdown for each candidate.

    Each candidate dict must have:
      profile_id, profile_type, rerank_score, semantic_score,
      availability, profile_skills (list[{name, canonical?, level}]), years (list[int])
    """
    cfg = config or DEFAULT_SCORING_CONFIG
    weights: dict[str, float] = cfg["weights"]
    version = str(cfg.get("version", "v1.0"))
    thresholds = cfg.get("fit_thresholds", DEFAULT_SCORING_CONFIG["fit_thresholds"])

    raw_rel = [float(c.get("rerank_score", 0.0)) for c in candidates]
    if not raw_rel:
        return []
    lo, hi = min(raw_rel), max(raw_rel)

    scored: list[dict[str, Any]] = []
    for cand, r_val in zip(candidates, raw_rel):
        if hi <= lo:
            rel_norm = 1.0 if r_val > 0 else 0.0
        else:
            rel_norm = (r_val - lo) / (hi - lo)

        sem_norm = max(0.0, min(1.0, float(cand.get("semantic_score", 0.0))))
        skill_ov = compute_skill_overlap(required_skills, cand.get("profile_skills") or [])
        avail_fit = compute_availability_fit(cand.get("availability"), urgency)
        rec = compute_recency(cand.get("years") or [])

        components = {
            "relevance": round(rel_norm, 4),
            "semantic": round(sem_norm, 4),
            "skill_overlap": round(skill_ov, 4),
            "availability_fit": round(avail_fit, 4),
            "recency": round(rec, 4),
        }
        final = sum(weights.get(k, 0.0) * v for k, v in components.items())
        final = round(max(0.0, min(1.0, final)), 4)

        breakdown = {
            "weights_version": version,
            "weights": weights,
            "components": components,
            "fit_label": fit_label(final, thresholds),
            "note": "Scores are a ranking aid, not a probability.",
        }
        scored.append({**cand, "final_score": final, "score_breakdown": breakdown})

    scored.sort(key=lambda x: (-x["final_score"], -x["score_breakdown"]["components"]["relevance"], x["profile_id"]))
    return scored
