"""Structured challenge requirements & complementary expertise identification."""

from __future__ import annotations

import re
from typing import Any


def _norm_tokens(text: str) -> set[str]:
    return {
        t
        for t in re.sub(r"[^a-z0-9\s-]", " ", text.lower()).split()
        if len(t) >= 3
    }


def extract_challenge_requirements(
    problem_row: dict[str, Any],
    problem_structure: dict[str, Any],
) -> dict[str, Any]:
    """Build a structured, non-fabricated challenge requirements representation.
    
    Prioritizes user-confirmed final values over raw AI suggestions, ensuring that
    the matching engine matches on user-validated intent rather than unconfirmed guesses.
    """
    structured = problem_row.get("structured")
    if not isinstance(structured, dict):
        structured = {}

    ai_sugg = structured.get("ai_suggestion") if isinstance(structured.get("ai_suggestion"), dict) else {}
    final_val = structured.get("final_values") if isinstance(structured.get("final_values"), dict) else {}

    def _str_list(val: Any) -> list[str]:
        if not isinstance(val, list):
            return []
        return [str(v).strip() for v in val if isinstance(v, str) and v.strip()]

    # Prioritize user-confirmed final_values, then direct structured, then ai_suggestion, then problem_structure
    confirmed_skills = _str_list(final_val.get("required_skills"))
    suggested_skills = (
        _str_list(structured.get("skills_needed"))
        or _str_list(structured.get("required_skills"))
        or _str_list(ai_sugg.get("required_skills"))
        or _str_list(problem_structure.get("required_skills"))
    )
    required_skills = confirmed_skills or suggested_skills
    is_user_confirmed = bool(confirmed_skills or final_val.get("research_areas"))

    research_areas = (
        _str_list(final_val.get("research_areas"))
        or _str_list(structured.get("research_areas"))
        or _str_list(ai_sugg.get("research_areas"))
        or _str_list(problem_structure.get("research_areas"))
    )
    methodologies = (
        _str_list(final_val.get("methodologies"))
        or _str_list(structured.get("methodologies"))
        or _str_list(structured.get("research_methods"))
        or _str_list(ai_sugg.get("methodologies"))
    )
    secondary_domains = _str_list(structured.get("secondary_domains")) or _str_list(ai_sugg.get("secondary_domains"))
    objectives = (
        _str_list(final_val.get("research_objectives"))
        or _str_list(structured.get("research_objectives"))
        or _str_list(ai_sugg.get("research_objectives"))
    )

    distinct_facets: list[str] = []
    seen: set[str] = set()
    for item in [*research_areas, *required_skills, *methodologies, *secondary_domains]:
        low = item.lower()
        if low not in seen:
            seen.add(low)
            distinct_facets.append(item)

    return {
        "primary_domain": problem_structure.get("domain") or problem_row.get("domain_slug") or "",
        "subdomain": problem_row.get("subdomain") or "",
        "research_areas": research_areas,
        "required_skills": required_skills,
        "confirmed_skills": confirmed_skills,
        "suggested_skills": suggested_skills if not confirmed_skills else [],
        "is_user_confirmed": is_user_confirmed,
        "methodologies": methodologies,
        "secondary_domains": secondary_domains,
        "research_objectives": objectives,
        "distinct_facets": distinct_facets[:12],
    }


def analyze_complementary_expertise(
    requirements: dict[str, Any],
    scored_candidates: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[str]]:
    """
    Identify which requirement facets each candidate covers and which capabilities are
    complementary to the top-ranked candidate, without penalizing individual relevance.
    Returns (updated_candidates, uncovered_facets).
    """
    facets: list[str] = requirements.get("distinct_facets") or []
    if not facets or not scored_candidates:
        return scored_candidates, facets

    facet_tokens = {f: _norm_tokens(f) for f in facets}
    all_covered: set[str] = set()
    top_covered: set[str] = set()

    enriched: list[dict[str, Any]] = []
    for idx, cand in enumerate(scored_candidates):
        p_row = cand.get("profile_row") or {}
        cand_text_parts = [
            " ".join(str(s.get("canonical") or s.get("name") or "") for s in (cand.get("profile_skills") or [])),
            " ".join(str(a) for a in (p_row.get("research_areas") or [])),
            " ".join(str(m) for m in (p_row.get("research_methods") or [])),
            " ".join(str(sp) for sp in (p_row.get("specialisations") or [])),
            str(p_row.get("industry_sector") or ""),
            str(p_row.get("job_title") or p_row.get("title") or ""),
            " ".join(str(ch.get("text") or "")[:300] for ch in (cand.get("chunks") or [])[:4]),
        ]
        cand_tokens = _norm_tokens(" ".join(cand_text_parts))

        covered: list[str] = []
        for f in facets:
            ftoks = facet_tokens[f]
            if not ftoks:
                continue
            overlap = len(ftoks & cand_tokens) / len(ftoks)
            if overlap >= 0.5:
                covered.append(f)
                all_covered.add(f)

        if idx == 0:
            top_covered = set(covered)
            complementary: list[str] = []
        else:
            complementary = [f for f in covered if f not in top_covered]

        breakdown = dict(cand.get("score_breakdown") or {})
        breakdown["complementarity"] = {
            "covered_requirements": covered,
            "complementary_to_lead": complementary,
        }
        enriched.append({**cand, "score_breakdown": breakdown})

    uncovered = [f for f in facets if f not in all_covered]
    return enriched, uncovered
