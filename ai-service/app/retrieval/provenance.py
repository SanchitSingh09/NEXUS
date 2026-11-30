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


def classify_field_provenance(
    *,
    field_name: str,
    source_provider: str,
    is_demonstration_seed: bool = False,
    is_user_confirmed: bool = False,
    has_external_id: bool = False,
) -> dict[str, Any]:
    """Classify field-level verification status without conflating retrieval with verification."""
    if is_demonstration_seed:
        status = "demonstration_seed"
    elif is_user_confirmed:
        status = "user_confirmed"
    elif source_provider in ("openalex", "crossref", "ror", "orcid") and has_external_id:
        status = "independently_verified" if source_provider in ("crossref", "ror", "orcid") else "externally_sourced"
    elif source_provider in ("openalex", "crossref", "ror", "orcid"):
        status = "externally_sourced"
    elif source_provider == "user_submitted":
        status = "self_declared"
    else:
        status = "unverified"

    return {
        "field_name": field_name,
        "source_provider": source_provider,
        "verification_status": status,
        "is_independently_verified": status == "independently_verified",
    }


def evaluate_expertise_support_python(
    links: list[dict[str, Any]],
    *,
    independently_verified: bool = False,
) -> dict[str, Any]:
    """Determine support level for an expertise claim without promoting inferred claims."""
    non_synthetic = [l for l in links if not l.get("is_synthetic")]
    has_pub = any(l.get("evidence_type") == "publication" for l in non_synthetic)
    has_proj = any(l.get("evidence_type") in ("project", "experience") for l in non_synthetic)
    has_ext = any(l.get("evidence_type") == "external_record" for l in non_synthetic)
    has_user = any(l.get("evidence_type") == "user_statement" for l in non_synthetic)
    distinct_sources = {(l.get("evidence_type"), l.get("source_provider") or "local") for l in non_synthetic}

    if independently_verified and non_synthetic:
        level = "independently_verified"
    elif len(distinct_sources) >= 2 and (has_pub or has_proj or has_ext):
        level = "multi_source_supported"
    elif has_pub:
        level = "publication_supported"
    elif has_proj:
        level = "project_supported"
    elif has_user:
        level = "self_declared"
    else:
        level = "insufficient_evidence"

    return {
        "support_level": level,
        "evidence_count": len(links),
        "non_synthetic_count": len(non_synthetic),
    }
