"""Semantic and contextual consistency validation for structured challenge analysis."""

from __future__ import annotations

import re
from typing import Any

from app.schemas.problem import ProblemStructure

_DANGLING_TAILS = {
    "a", "an", "and", "or", "of", "in", "into", "for", "with", "to", "by", "from",
    "on", "at", "as", "the", "no", "almost", "near", "around", "across", "during",
    "real-time", "daily", "flash", "severe", "high", "low", "new",
}

_BROKEN_PATTERNS = (
    re.compile(r"\bwith\s+almost\s+no\s+in\b", re.IGNORECASE),
    re.compile(r"\b(?:and|or)\s+in\b", re.IGNORECASE),
    re.compile(r"\b(?:for|of|to|with)\s*$", re.IGNORECASE),
)

_CRITICAL_EVIDENCE = (
    "fatal", "outbreak", "severe contamination", "toxic", "poisoning", "emergency",
    "life-threatening", "collapse", "maternal mortality", "death", "mortality",
)


def validate_title_quality(
    title: str,
    subdomain: str,
    geography: str | None = None,
) -> tuple[str, bool, list[str]]:
    """Verify title is grammatically complete and problem-focused; regenerate if malformed."""
    warnings: list[str] = []
    cleaned = " ".join(title.strip().split()).rstrip(".,;:")
    words = cleaned.split()

    has_broken_pattern = any(p.search(cleaned) for p in _BROKEN_PATTERNS)
    dangling_end = bool(words) and words[-1].lower() in _DANGLING_TAILS
    too_short = len(words) < 3

    if not has_broken_pattern and not dangling_end and not too_short:
        return cleaned, False, warnings

    # Attempt trimming dangling tail if core phrase remains >= 3 words and no broken middle pattern
    if not has_broken_pattern and len(words) > 3:
        trimmed = list(words)
        while len(trimmed) > 3 and trimmed[-1].lower() in _DANGLING_TAILS:
            trimmed.pop()
        if trimmed[-1].lower() not in _DANGLING_TAILS and len(trimmed) >= 3:
            candidate = " ".join(trimmed)
            if not any(p.search(candidate) for p in _BROKEN_PATTERNS):
                warnings.append("Title trimmed to remove incomplete trailing phrase.")
                return candidate, True, warnings

    # Controlled regeneration from verified subdomain + geography (no hardcoded titles)
    regen = f"{subdomain} Challenges"
    if geography and geography.lower() not in regen.lower():
        with_geo = f"{subdomain} Challenges in {geography}"
        if len(with_geo.split()) <= 12 and len(with_geo) <= 135:
            regen = with_geo
    warnings.append("Title regenerated from verified research subdomain for grammatical completeness.")
    return regen[:135], True, warnings


def validate_semantic_consistency(
    text: str,
    structure: ProblemStructure,
    extended_meta: dict[str, Any] | None = None,
) -> tuple[ProblemStructure, dict[str, Any]]:
    """Run cross-field semantic consistency checks and return (updated_structure, audit_report)."""
    meta = dict(extended_meta or {})
    repaired_fields: list[str] = []
    warnings: list[str] = list(meta.get("warnings") or [])

    # 1. Title completeness & relevance check
    checked_title, title_repaired, title_warnings = validate_title_quality(
        structure.title_suggestion,
        structure.subdomain,
        structure.geography,
    )
    if title_repaired:
        repaired_fields.append("title_suggestion")
        warnings.extend(title_warnings)

    # 2. Urgency evidence consistency check
    text_lower = text.lower()
    urgency = structure.urgency
    urgency_reason = structure.urgency_reason
    if urgency == "critical" and not any(term in text_lower for term in _CRITICAL_EVIDENCE):
        warnings.append("Critical urgency assigned without explicit life-safety or acute hazard evidence; review recommended.")

    # 3. Secondary domains must not duplicate primary domain
    sec_domains = [d for d in structure.secondary_domains if d != structure.domain]
    if len(sec_domains) != len(structure.secondary_domains):
        repaired_fields.append("secondary_domains")

    updated = structure.model_copy(
        update={
            "title_suggestion": checked_title,
            "secondary_domains": sec_domains,
            "urgency": urgency,
            "urgency_reason": urgency_reason,
        }
    )

    audit = {
        "passed": len(repaired_fields) == 0,
        "repaired_fields": repaired_fields,
        "warnings": warnings,
    }
    meta["warnings"] = warnings
    meta["consistency_checks"] = audit
    return updated, meta
