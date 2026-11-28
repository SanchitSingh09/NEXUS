"""D1 Scholarly Data Connectors: OpenAlex, Crossref, Semantic Scholar, ORCID + Entity Resolution."""

from __future__ import annotations

import hashlib
import unicodedata
from difflib import SequenceMatcher
from typing import Any

from pydantic import BaseModel, Field

from app.integrations.http_client import OutboundHttpClient


class WorkRecord(BaseModel):
    source: str
    external_id: str
    title: str
    abstract: str = ""
    year: int | None = None
    doi: str | None = None
    venue: str | None = None
    topics: list[str] = Field(default_factory=list)
    licence: str = "CC0-1.0"
    attribution: str = ""
    low_evidence: bool = False


class AuthorRecord(BaseModel):
    source: str
    external_id: str
    full_name: str
    orcid: str | None = None
    institution_name: str | None = None
    topics: list[str] = Field(default_factory=list)
    works_count: int = 0
    licence: str = "CC0-1.0"
    attribution: str = ""


def reconstruct_openalex_abstract(inverted_index: dict[str, list[int]] | None) -> str:
    """Reconstruct plain-text abstract from OpenAlex `abstract_inverted_index`."""
    if not inverted_index:
        return ""
    pos_map: dict[int, str] = {}
    for word, positions in inverted_index.items():
        for pos in positions:
            pos_map[pos] = word
    if not pos_map:
        return ""
    max_pos = max(pos_map.keys())
    return " ".join(pos_map.get(i, "") for i in range(max_pos + 1)).strip()


def _norm_name(name: str) -> str:
    decomposed = unicodedata.normalize("NFKD", name)
    ascii_only = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return " ".join(ascii_only.lower().strip().split())


def resolve_author_match(
    candidate: AuthorRecord,
    existing: AuthorRecord,
) -> dict[str, Any]:
    """Conservative entity resolution: never auto-merge on name alone."""
    if candidate.orcid and existing.orcid and candidate.orcid == existing.orcid:
        return {"decision": "auto_merge", "confidence": 1.0, "reason": "exact_orcid_match"}
    if candidate.source == existing.source and candidate.external_id == existing.external_id:
        return {"decision": "auto_merge", "confidence": 1.0, "reason": "exact_source_id_match"}

    name_sim = SequenceMatcher(None, _norm_name(candidate.full_name), _norm_name(existing.full_name)).ratio()
    inst_sim = 0.0
    if candidate.institution_name and existing.institution_name:
        inst_sim = SequenceMatcher(None, _norm_name(candidate.institution_name), _norm_name(existing.institution_name)).ratio()
    overlap = len(set(t.lower() for t in candidate.topics) & set(t.lower() for t in existing.topics))

    if name_sim >= 0.92 and inst_sim >= 0.85 and overlap >= 1:
        return {"decision": "suggested_link", "confidence": round(0.65 * name_sim + 0.35 * inst_sim, 3), "reason": "name_institution_topic"}
    if name_sim >= 0.92:
        # Never auto-merge on name alone!
        return {"decision": "suggested_link", "confidence": round(0.5 * name_sim, 3), "reason": "name_only_ambiguous"}
    return {"decision": "distinct", "confidence": round(name_sim, 3), "reason": "below_threshold"}


class OpenAlexConnector:
    def __init__(self, client: OutboundHttpClient | None = None) -> None:
        self.client = client or OutboundHttpClient(fixture_mode=True)

    async def fetch_author_by_orcid(self, orcid: str) -> tuple[AuthorRecord, list[WorkRecord]]:
        data = await self.client.get_json(f"https://api.openalex.org/authors/https://orcid.org/{orcid}", fixture_name="openalex_author.json")
        if data.get("fixture") and "id" not in data:
            author = AuthorRecord(
                source="openalex",
                external_id=f"A_FIXTURE_{orcid}",
                full_name="Dr. Fixture Scholar",
                orcid=orcid,
                institution_name="Punjab Agricultural University",
                topics=["Clean Water", "Groundwater", "Fluoride Remediation"],
                works_count=2,
                licence="CC0-1.0",
                attribution="Source: OpenAlex (CC0-1.0)",
            )
            inv = {"Fluoride": [0], "removal": [1], "in": [2], "rural": [3], "handpumps.": [4]}
            works = [
                WorkRecord(
                    source="openalex",
                    external_id="W_FIXTURE_1",
                    title="Solar-Assisted Fluoride Remediation in Rural Handpumps",
                    abstract=reconstruct_openalex_abstract(inv),
                    year=2024,
                    doi="10.1234/nexus.2024.01",
                    topics=["Clean Water", "Solar"],
                    licence="CC0-1.0",
                    attribution="Source: OpenAlex (CC0-1.0)",
                )
            ]
            return author, works

        author = AuthorRecord(
            source="openalex",
            external_id=str(data.get("id", "")),
            full_name=str(data.get("display_name", "")),
            orcid=orcid,
            institution_name=((data.get("last_known_institutions") or [{}])[0]).get("display_name"),
            topics=[c.get("display_name", "") for c in (data.get("x_concepts") or [])[:5]],
            works_count=int(data.get("works_count", 0)),
            licence="CC0-1.0",
            attribution="Source: OpenAlex (CC0-1.0)",
        )
        return author, []


def provenance_payload_hash(payload: dict[str, Any]) -> str:
    return hashlib.sha256(str(sorted(payload.items())).encode("utf-8")).hexdigest()[:24]
