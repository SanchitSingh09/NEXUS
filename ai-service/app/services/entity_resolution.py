"""Conservative entity resolution & publication deduplication for NEXUS Match."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class ResolutionDecision:
    action: str  # "confirmed_match" | "flag_for_review" | "keep_separate"
    link_status: str  # "confirmed" | "suggested" | "ambiguous"
    confidence: float
    matched_by: str
    reason: str


def _norm(val: str | None) -> str:
    return re.sub(r"\s+", " ", (val or "").strip().lower())


def resolve_author_conservatively(
    incoming: dict[str, Any],
    existing: dict[str, Any],
) -> ResolutionDecision:
    """
    Conservative author resolution:
    - Never auto-merge solely on identical/similar names or unvalidated emails.
    - Confirmed match requires exact ORCID or exact OpenAlex author ID.
    - Name + institution or shared DOI -> 'suggested' (flagged for review, not auto-merged).
    """
    in_orcid = _norm(incoming.get("orcid"))
    ex_orcid = _norm(existing.get("orcid"))
    if in_orcid and ex_orcid and in_orcid == ex_orcid:
        return ResolutionDecision(
            action="confirmed_match",
            link_status="confirmed",
            confidence=0.98,
            matched_by="orcid",
            reason="Exact ORCID identifier match.",
        )

    in_oax = _norm(incoming.get("openalex_author_id"))
    ex_oax = _norm(existing.get("openalex_author_id"))
    if in_oax and ex_oax and in_oax == ex_oax:
        return ResolutionDecision(
            action="confirmed_match",
            link_status="confirmed",
            confidence=0.96,
            matched_by="openalex_author_id",
            reason="Exact OpenAlex author identifier match.",
        )

    same_name = bool(_norm(incoming.get("name")) and _norm(incoming.get("name")) == _norm(existing.get("name")))
    same_inst = bool(
        _norm(incoming.get("institution"))
        and _norm(incoming.get("institution")) == _norm(existing.get("institution"))
    )
    shared_doi = bool(_norm(incoming.get("shared_doi")))

    if same_name and (same_inst or shared_doi):
        return ResolutionDecision(
            action="flag_for_review",
            link_status="suggested",
            confidence=0.72,
            matched_by="name_and_institution" if same_inst else "name_and_publication",
            reason="Name plus institution or shared DOI overlap; flagged for human review without auto-merging.",
        )

    return ResolutionDecision(
        action="keep_separate",
        link_status="ambiguous",
        confidence=0.35 if same_name else 0.05,
        matched_by="name_only" if same_name else "none",
        reason=(
            "Name-only match is insufficient for automatic merging; preserving separate records."
            if same_name
            else "No reliable shared identifier."
        ),
    )


def deduplicate_publication_key(pub: dict[str, Any]) -> str:
    """
    Build a reliable publication deduplication key using DOI or OpenAlex work ID first.
    Never deduplicate solely on similar titles.
    """
    doi = _norm(pub.get("doi"))
    if doi:
        doi = re.sub(r"^https?://(dx\.)?doi\.org/", "", doi)
        return f"doi:{doi}"

    oax = _norm(pub.get("openalex_work_id"))
    if oax:
        return f"openalex:{oax}"

    title = _norm(pub.get("title"))
    year = str(pub.get("year") or "")
    venue = _norm(pub.get("venue"))
    return f"meta:{title}|{year}|{venue}"
