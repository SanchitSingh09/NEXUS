"""Real public HTTP connectors for OpenAlex, Crossref, ROR, and optional ORCID / Semantic Scholar."""

from __future__ import annotations

import asyncio
import os
import random
from typing import Any

import httpx

from app.core.logging import get_logger
from app.integrations.scholarly.connectors import reconstruct_openalex_abstract

logger = get_logger("ingestion.providers")

_USER_AGENT = "NEXUS-Match/1.0 (https://github.com/nexus-match; mailto:research-data@nexus-match.org)"


async def _get_json_with_backoff(
    client: httpx.AsyncClient,
    url: str,
    *,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    max_attempts: int = 3,
) -> dict[str, Any] | None:
    req_headers = {"User-Agent": _USER_AGENT, "Accept": "application/json", **(headers or {})}
    for attempt in range(max_attempts):
        try:
            resp = await client.get(url, params=params, headers=req_headers)
            if resp.status_code == 200:
                return resp.json()
            if resp.status_code == 404:
                return None
            if resp.status_code in (429, 500, 502, 503, 504):
                retry_after = resp.headers.get("Retry-After")
                delay = float(retry_after) if retry_after and retry_after.isdigit() else (0.8 * (2 ** attempt) + random.uniform(0.1, 0.4))
                if attempt < max_attempts - 1:
                    await asyncio.sleep(min(10.0, delay))
                    continue
                return None
            logger.warning("provider_http_error", url=url, status=resp.status_code)
            return None
        except Exception as exc:
            if attempt < max_attempts - 1:
                await asyncio.sleep(0.6 * (2 ** attempt))
                continue
            logger.warning("provider_request_failed", url=url, error=str(exc)[:160])
            return None
    return None


class OpenAlexRealClient:
    """Official OpenAlex REST API client (CC0-1.0, cursor pagination)."""

    BASE_URL = "https://api.openalex.org"

    def __init__(self, mailto: str | None = None, api_key: str | None = None) -> None:
        self.mailto = (mailto or os.environ.get("OPENALEX_MAILTO", "")).strip() or None
        self.api_key = (api_key or os.environ.get("OPENALEX_API_KEY", "")).strip() or None

    async def fetch_works_page(
        self,
        client: httpx.AsyncClient,
        *,
        query: str,
        cursor: str = "*",
        per_page: int = 100,
    ) -> tuple[list[dict[str, Any]], str | None]:
        params: dict[str, Any] = {
            "search": query,
            "filter": "has_abstract:true,type:article,publication_year:>2018,is_retracted:false",
            "per-page": min(100, max(1, per_page)),
            "cursor": cursor,
        }
        if self.mailto:
            params["mailto"] = self.mailto
        if self.api_key:
            params["api_key"] = self.api_key

        data = await _get_json_with_backoff(client, f"{self.BASE_URL}/works", params=params)
        if not data:
            return [], None

        results = data.get("results") or []
        next_cursor = (data.get("meta") or {}).get("next_cursor")
        parsed: list[dict[str, Any]] = []
        for w in results:
            abstract = reconstruct_openalex_abstract(w.get("abstract_inverted_index"))
            title = (w.get("display_name") or w.get("title") or "").strip()
            if not title or len(abstract) < 40:
                continue
            doi_raw = w.get("doi")
            doi = doi_raw.replace("https://doi.org/", "").strip() if isinstance(doi_raw, str) else None
            primary_loc = w.get("primary_location") or {}
            source_obj = primary_loc.get("source") or {}
            venue = source_obj.get("display_name")
            landing_url = primary_loc.get("landing_page_url") or (f"https://doi.org/{doi}" if doi else w.get("id"))
            topics = [t.get("display_name", "") for t in (w.get("topics") or [])[:6] if t.get("display_name")]
            keywords = [k.get("display_name", "") for k in (w.get("keywords") or [])[:8] if k.get("display_name")] or topics

            authorships = []
            for a in (w.get("authorships") or [])[:4]:
                author = a.get("author") or {}
                aid = author.get("id")
                aname = (author.get("display_name") or "").strip()
                if not aid or not aname:
                    continue
                orcid_raw = author.get("orcid")
                orcid = orcid_raw.replace("https://orcid.org/", "").strip() if isinstance(orcid_raw, str) else None
                insts = a.get("institutions") or []
                inst_obj = insts[0] if insts else {}
                authorships.append(
                    {
                        "openalex_author_id": aid,
                        "full_name": aname,
                        "orcid": orcid,
                        "institution": {
                            "openalex_id": inst_obj.get("id"),
                            "ror": inst_obj.get("ror"),
                            "name": inst_obj.get("display_name"),
                            "country": inst_obj.get("country_code"),
                            "type": inst_obj.get("type"),
                        }
                        if inst_obj.get("display_name")
                        else None,
                    }
                )
            if not authorships:
                continue

            parsed.append(
                {
                    "openalex_work_id": str(w.get("id")),
                    "doi": doi,
                    "title": title[:500],
                    "abstract": abstract[:4000],
                    "year": int(w.get("publication_year") or 2023),
                    "venue": venue[:250] if venue else None,
                    "url": landing_url,
                    "keywords": [k[:80] for k in keywords if k],
                    "topics": topics,
                    "licence": "CC0-1.0",
                    "authorships": authorships,
                }
            )
        return parsed, next_cursor


class CrossrefVerifier:
    """Official Crossref REST API client for DOI verification & metadata cross-checking."""

    BASE_URL = "https://api.crossref.org"

    def __init__(self, mailto: str | None = None) -> None:
        self.mailto = (mailto or os.environ.get("CROSSREF_MAILTO", "")).strip() or None
        self._cache: dict[str, dict[str, Any]] = {}

    async def verify_doi(
        self,
        client: httpx.AsyncClient,
        doi: str,
        *,
        expected_title: str | None = None,
    ) -> dict[str, Any]:
        clean_doi = doi.replace("https://doi.org/", "").strip().lower()
        if clean_doi in self._cache:
            return self._cache[clean_doi]

        params = {"mailto": self.mailto} if self.mailto else None
        data = await _get_json_with_backoff(client, f"{self.BASE_URL}/works/{clean_doi}", params=params)
        if not data or "message" not in data:
            out = {"verified": False, "status": "unresolved", "doi": clean_doi, "agency": None}
            self._cache[clean_doi] = out
            return out

        msg = data["message"]
        titles = msg.get("title") or []
        cr_title = (titles[0] if titles else "").strip()
        title_match = True
        if expected_title and cr_title:
            a = set(expected_title.lower().split())
            b = set(cr_title.lower().split())
            title_match = len(a & b) / max(1, min(len(a), len(b))) >= 0.45

        out = {
            "verified": bool(cr_title) and title_match,
            "status": "verified" if (cr_title and title_match) else "title_mismatch",
            "doi": clean_doi,
            "canonical_url": f"https://doi.org/{clean_doi}",
            "title": cr_title,
            "publisher": msg.get("publisher"),
            "agency": "crossref",
        }
        self._cache[clean_doi] = out
        return out


class RorRealClient:
    """Official Research Organization Registry (ROR) API client for canonical institutions."""

    BASE_URL = "https://api.ror.org"

    def __init__(self) -> None:
        self._cache: dict[str, dict[str, Any]] = {}

    async def fetch_by_ror_id(self, client: httpx.AsyncClient, ror_url_or_id: str) -> dict[str, Any] | None:
        ror_id = ror_url_or_id.rstrip("/").split("/")[-1]
        if ror_id in self._cache:
            return self._cache[ror_id]
        data = await _get_json_with_backoff(client, f"{self.BASE_URL}/organizations/{ror_id}")
        if not data:
            return None
        names = data.get("names") or []
        official_name = next((n.get("value") for n in names if "ror_display" in (n.get("types") or [])), None)
        if not official_name and names:
            official_name = names[0].get("value")
        if not official_name:
            official_name = data.get("name")
        locs = data.get("locations") or []
        geo = (locs[0].get("geonames_details") or {}) if locs else {}
        links = data.get("links") or []
        website = next((l.get("value") for l in links if l.get("type") == "website"), None)
        out = {
            "ror_id": f"https://ror.org/{ror_id}",
            "name": official_name,
            "country": geo.get("country_name") or geo.get("country_code") or "Unknown",
            "city": geo.get("name") or "Unknown",
            "website": website,
            "types": data.get("types") or [],
        }
        self._cache[ror_id] = out
        return out
