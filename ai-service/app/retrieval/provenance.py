"""Deterministic data provenance and verification-status classification for NEXUS Match."""

from __future__ import annotations

import re
from typing import Any

_SYNTHETIC_DOI_RE = re.compile(r"^10\.1016/j\.nexus\.\d{4}\.\d+$", re.IGNORECASE)
_ORCID_RE = re.compile(r"^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$", re.IGNORECASE)


def is_synthetic_doi(doi: str | None) -> bool:
    if not doi:
        return False
    return bool(_SYNTHETIC_DOI_RE.match(doi.strip()))


def classify_record_provenance(
    *,
    email: str | None = None,
    orcid: str | None = None,
    dois: list[str] | None = None,
    external_source: str | None = None,
    source_urls: list[str] | None = None,
) -> dict[str, Any]:
    """
    Classify provenance honestly:
    - demonstration_seed: synthetic @example.com account or synthetic 10.1016/j.nexus.* DOIs
    - verified_external: real external scholarly source (OpenAlex/Crossref/ORCID/real DOI)
    - user_submitted: user-entered profile without external scholarly verification yet
    """
    email_low = (email or "").strip().lower()
    doi_list = [d.strip() for d in (dois or []) if d and d.strip()]
    url_list = [u.strip() for u in (source_urls or []) if u and u.strip()]

    has_synthetic_email = email_low.endswith("@example.com") or email_low.endswith("@nexus-demo.local")
    has_synthetic_doi = any(is_synthetic_doi(d) for d in doi_list)

    if has_synthetic_email or has_synthetic_doi:
        return {
            "provenance_status": "demonstration_seed",
            "provenance_label": "Demonstration / Seed Record",
            "is_verified": False,
            "source_attribution": "NEXUS Demonstration Seed Dataset (not independently verified external scholarship)",
        }

    has_real_doi = any(not is_synthetic_doi(d) for d in doi_list)
    has_real_orcid = bool(orcid and _ORCID_RE.match(orcid.strip()))
    has_external_url = any(
        any(host in u.lower() for host in ("openalex.org", "orcid.org", "crossref.org", "doi.org", "semanticscholar.org"))
        for u in url_list
    )

    if external_source in ("openalex", "crossref", "orcid", "semantic_scholar") or has_real_doi or has_real_orcid or has_external_url:
        return {
            "provenance_status": "verified_external",
            "provenance_label": "Verified Scholarly Source",
            "is_verified": True,
            "source_attribution": f"Verified via {external_source or 'external scholarly identifier (DOI/ORCID)'}",
        }

    return {
        "provenance_status": "user_submitted",
        "provenance_label": "Profile-Submitted (Unverified)",
        "is_verified": False,
        "source_attribution": "Self-reported platform profile (pending external scholarly verification)",
    }


def qualitative_match_strength(score: float, *, low_evidence: bool = False) -> dict[str, str]:
    """Map calibrated relevance score + evidence completeness to honest qualitative category."""
    if low_evidence and score < 0.55:
        return {
            "category": "Insufficient evidence",
            "reason": "Limited indexed evidence; only isolated or partial overlap found.",
        }
    if score >= 0.72 and not low_evidence:
        return {
            "category": "Strong relevance",
            "reason": "Direct alignment across primary domain, research focus, and supporting evidence.",
        }
    if score >= 0.48:
        return {
            "category": "Relevant",
            "reason": "Meaningful overlap with the challenge domain, methods, or required expertise.",
        }
    if score >= 0.30:
        return {
            "category": "Potentially complementary",
            "reason": "Partial or interdisciplinary overlap; review supporting evidence before outreach.",
        }
    return {
        "category": "Insufficient evidence",
        "reason": "Below minimum relevance threshold for strong collaborator recommendation.",
    }
