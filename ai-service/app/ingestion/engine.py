"""Centralised, idempotent scholarly ingestion engine backed by PostgreSQL."""

from __future__ import annotations

import asyncio
import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Any

import httpx
import psycopg
from psycopg.rows import dict_row

from app.config import get_settings
from app.core.logging import get_logger
from app.ingestion.providers import CrossrefVerifier, OpenAlexRealClient, RorRealClient

logger = get_logger("ingestion.engine")

BALANCED_DOMAIN_QUERIES: list[tuple[str, str]] = [
    ("clean-water-sanitation", "groundwater fluoride arsenic drinking water filtration rural"),
    ("sustainable-agriculture", "precision agriculture soil moisture irrigation smallholder crop yield"),
    ("healthcare-access", "rural maternal health primary care vaccine cold chain telemedicine"),
    ("climate-resilience", "urban heat island flood adaptation mangrove biodiversity conservation"),
    ("education-equity", "stem education vernacular offline digital learning rural schools"),
    ("urban-mobility", "public transit pedestrian road safety urban mobility planning"),
    ("waste-management", "municipal solid waste recycling landfill methane circular economy"),
    ("renewable-energy", "solar mini grid battery energy storage rural electrification"),
    ("public-safety", "urban street safety emergency dispatch crime prevention public systems"),
    ("financial-inclusion", "microfinance crop insurance mobile money rural financial inclusion"),
    ("disaster-response", "cyclone early warning flood disaster relief logistics"),
    ("digital-inclusion", "cybersecurity data privacy rural broadband assistive technology"),
]

_INST_TYPE_MAP = {
    "education": "university",
    "facility": "research_institute",
    "company": "company",
    "nonprofit": "ngo",
    "government": "government",
}

_PAUSED_JOBS: set[str] = set()


def _payload_hash(obj: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, default=str).encode("utf-8")).hexdigest()[:32]


def _ensure_external_sources(conn: psycopg.Connection[dict[str, Any]]) -> None:
    sources = [
        ("openalex", "https://api.openalex.org", "CC0-1.0", "10 req/sec polite pool", "Source: OpenAlex (CC0-1.0)", True),
        ("crossref", "https://api.crossref.org", "Open Bibliographic Metadata", "Polite pool", "Source: Crossref REST API", True),
        ("ror", "https://api.ror.org", "CC0-1.0", "Public API", "Source: Research Organization Registry (CC0-1.0)", True),
        ("orcid", "https://pub.orcid.org/v3.0", "CC0-1.0", "Optional Public API", "Source: ORCID Public API", False),
        ("semantic_scholar", "https://api.semanticscholar.org", "Provider Terms", "Optional Public API", "Source: Semantic Scholar API", False),
    ]
    for name, base_url, licence, rate_limit, attribution, enabled in sources:
        conn.execute(
            """
            INSERT INTO external_sources (id, name, "baseUrl", licence, "rateLimit", attribution, enabled, "updatedAt")
            VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
            ON CONFLICT (name) DO UPDATE SET
              "baseUrl" = EXCLUDED."baseUrl",
              licence = EXCLUDED.licence,
              "rateLimit" = EXCLUDED."rateLimit",
              attribution = EXCLUDED.attribution,
              "updatedAt" = NOW()
            """,
            (str(uuid.uuid4()), name, base_url, licence, rate_limit, attribution, enabled),
        )


def _upsert_institution(
    conn: psycopg.Connection[dict[str, Any]],
    inst: dict[str, Any],
    ror_data: dict[str, Any] | None = None,
) -> str:
    ext_id = inst.get("ror") or inst.get("openalex_id") or inst["name"].strip().lower()
    existing = conn.execute(
        """
        SELECT "entityId" FROM external_records
        WHERE source = 'openalex' AND "externalId" = %s AND "entityType" = 'institution'
        """,
        (str(ext_id),),
    ).fetchone()
    if existing and existing["entityId"]:
        return str(existing["entityId"])

    name = (ror_data or {}).get("name") or inst["name"]
    country = (ror_data or {}).get("country") or inst.get("country") or "Unknown"
    city = (ror_data or {}).get("city") or "Unknown"
    website = (ror_data or {}).get("website")
    raw_type = str(inst.get("type") or "education").lower()
    inst_type = _INST_TYPE_MAP.get(raw_type, "research_institute")

    row = conn.execute(
        """
        SELECT id FROM institutions WHERE lower(name) = lower(%s) AND lower(country) = lower(%s) LIMIT 1
        """,
        (name, country),
    ).fetchone()
    if row:
        inst_id = str(row["id"])
    else:
        inst_id = str(uuid.uuid4())
        conn.execute(
            """
            INSERT INTO institutions (id, name, type, country, city, website, description, "createdAt", "updatedAt")
            VALUES (%s, %s, %s::"InstitutionType", %s, %s, %s, %s, NOW(), NOW())
            """,
            (
                inst_id,
                name[:240],
                inst_type,
                country[:100],
                city[:100],
                website,
                f"Imported from OpenAlex/ROR ({inst.get('ror') or inst.get('openalex_id') or 'external'})",
            ),
        )

    conn.execute(
        """
        INSERT INTO external_records (id, source, "externalId", "entityType", "entityId", "payloadHash", licence, "attributionText", "retrievedAt", status)
        VALUES (%s, 'openalex', %s, 'institution', %s, %s, 'CC0-1.0', 'Source: OpenAlex / ROR (CC0-1.0)', NOW(), 'linked')
        ON CONFLICT (source, "externalId", "entityType") DO UPDATE SET
          "entityId" = EXCLUDED."entityId",
          "payloadHash" = EXCLUDED."payloadHash",
          "retrievedAt" = NOW()
        """,
        (str(uuid.uuid4()), str(ext_id), inst_id, _payload_hash(inst)),
    )
    return inst_id


def _upsert_researcher(
    conn: psycopg.Connection[dict[str, Any]],
    author: dict[str, Any],
    institution_id: str | None,
    topics: list[str],
) -> tuple[str, bool]:
    """Return (researcher_profile_id, inserted_new)."""
    ext_id = str(author["openalex_author_id"])
    orcid = author.get("orcid")

    existing = conn.execute(
        """
        SELECT "entityId" FROM external_records
        WHERE source = 'openalex' AND "externalId" = %s AND "entityType" = 'researcher'
        """,
        (ext_id,),
    ).fetchone()
    if existing and existing["entityId"]:
        return str(existing["entityId"]), False

    if orcid:
        by_orcid = conn.execute(
            'SELECT id FROM researcher_profiles WHERE orcid = %s LIMIT 1',
            (orcid,),
        ).fetchone()
        if by_orcid:
            rp_id = str(by_orcid["id"])
            conn.execute(
                """
                INSERT INTO external_records (id, source, "externalId", "entityType", "entityId", "payloadHash", licence, "attributionText", "retrievedAt", status)
                VALUES (%s, 'openalex', %s, 'researcher', %s, %s, 'CC0-1.0', 'Source: OpenAlex (CC0-1.0)', NOW(), 'linked')
                ON CONFLICT (source, "externalId", "entityType") DO NOTHING
                """,
                (str(uuid.uuid4()), ext_id, rp_id, _payload_hash(author)),
            )
            return rp_id, False

    short_aid = ext_id.rstrip("/").split("/")[-1].lower()
    sys_email = f"openalex+{short_aid}@external.nexus-match.internal"
    user_row = conn.execute("SELECT id FROM users WHERE email = %s LIMIT 1", (sys_email,)).fetchone()
    if user_row:
        user_id = str(user_row["id"])
    else:
        user_id = str(uuid.uuid4())
        conn.execute(
            """
            INSERT INTO users (id, email, "passwordHash", "fullName", role, status, "createdAt", "updatedAt")
            VALUES (%s, %s, NULL, %s, 'researcher'::"UserRole", 'active'::"UserStatus", NOW(), NOW())
            """,
            (user_id, sys_email, author["full_name"][:180]),
        )

    rp_row = conn.execute('SELECT id FROM researcher_profiles WHERE "userId" = %s LIMIT 1', (user_id,)).fetchone()
    if rp_row:
        rp_id = str(rp_row["id"])
        inserted = False
    else:
        rp_id = str(uuid.uuid4())
        links_json = json.dumps({"openalex_id": ext_id, "openalex_url": ext_id, "source": "openalex"})
        conn.execute(
            """
            INSERT INTO researcher_profiles (
              id, "userId", "institutionId", title, department, bio, "researchAreas",
              availability, languages, orcid, links, discoverable, "indexStatus", "createdAt", "updatedAt"
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, 'open'::"Availability", %s, %s, %s::jsonb, true, 'pending'::"IndexStatus", NOW(), NOW())
            """,
            (
                rp_id,
                user_id,
                institution_id,
                "External Academic Researcher",
                None,
                f"External scholarly author record imported from OpenAlex ({ext_id}).",
                topics[:6],
                ["en"],
                orcid,
                links_json,
            ),
        )
        inserted = True

    conn.execute(
        """
        INSERT INTO external_records (id, source, "externalId", "entityType", "entityId", "payloadHash", licence, "attributionText", "retrievedAt", status)
        VALUES (%s, 'openalex', %s, 'researcher', %s, %s, 'CC0-1.0', 'Source: OpenAlex (CC0-1.0)', NOW(), 'linked')
        ON CONFLICT (source, "externalId", "entityType") DO UPDATE SET
          "entityId" = EXCLUDED."entityId",
          "payloadHash" = EXCLUDED."payloadHash",
          "retrievedAt" = NOW()
        """,
        (str(uuid.uuid4()), ext_id, rp_id, _payload_hash(author)),
    )
    return rp_id, inserted


def _upsert_publication(
    conn: psycopg.Connection[dict[str, Any]],
    work: dict[str, Any],
    researcher_profile_id: str,
    crossref_status: str | None = None,
) -> tuple[str, str]:
    """Return (publication_id, action: 'inserted' | 'updated' | 'duplicate')."""
    ext_id = str(work["openalex_work_id"])
    doi = work.get("doi")

    existing = conn.execute(
        """
        SELECT "entityId", "payloadHash" FROM external_records
        WHERE source = 'openalex' AND "externalId" = %s AND "entityType" = 'publication'
        """,
        (ext_id,),
    ).fetchone()
    new_hash = _payload_hash(work)
    if existing and existing["entityId"]:
        if existing["payloadHash"] == new_hash:
            return str(existing["entityId"]), "duplicate"
        conn.execute(
            """
            UPDATE publications SET title = %s, abstract = %s, year = %s, venue = %s, url = %s, doi = %s, keywords = %s, "updatedAt" = NOW()
            WHERE id = %s
            """,
            (
                work["title"],
                work["abstract"],
                work["year"],
                work["venue"],
                work["url"],
                doi,
                work["keywords"][:10],
                existing["entityId"],
            ),
        )
        conn.execute(
            'UPDATE external_records SET "payloadHash" = %s, "retrievedAt" = NOW() WHERE source = \'openalex\' AND "externalId" = %s AND "entityType" = \'publication\'',
            (new_hash, ext_id),
        )
        return str(existing["entityId"]), "updated"

    if doi:
        by_doi = conn.execute("SELECT id FROM publications WHERE lower(doi) = lower(%s) LIMIT 1", (doi,)).fetchone()
        if by_doi:
            pub_id = str(by_doi["id"])
            conn.execute(
                """
                INSERT INTO external_records (id, source, "externalId", "entityType", "entityId", "payloadHash", licence, "attributionText", "retrievedAt", status)
                VALUES (%s, 'openalex', %s, 'publication', %s, %s, 'CC0-1.0', 'Source: OpenAlex (CC0-1.0)', NOW(), 'linked')
                ON CONFLICT (source, "externalId", "entityType") DO NOTHING
                """,
                (str(uuid.uuid4()), ext_id, pub_id, new_hash),
            )
            return pub_id, "duplicate"

    pub_id = str(uuid.uuid4())
    conn.execute(
        """
        INSERT INTO publications (id, "researcherProfileId", title, abstract, year, venue, url, doi, keywords, "createdAt", "updatedAt")
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW())
        """,
        (
            pub_id,
            researcher_profile_id,
            work["title"],
            work["abstract"],
            work["year"],
            work["venue"],
            work["url"],
            doi,
            work["keywords"][:10],
        ),
    )
    attr = f"Source: OpenAlex (CC0-1.0){' · Crossref ' + crossref_status if crossref_status else ''}"
    conn.execute(
        """
        INSERT INTO external_records (id, source, "externalId", "entityType", "entityId", "payloadHash", licence, "attributionText", "retrievedAt", status)
        VALUES (%s, 'openalex', %s, 'publication', %s, %s, 'CC0-1.0', %s, NOW(), %s)
        ON CONFLICT (source, "externalId", "entityType") DO UPDATE SET
          "entityId" = EXCLUDED."entityId",
          "payloadHash" = EXCLUDED."payloadHash",
          "retrievedAt" = NOW()
        """,
        (str(uuid.uuid4()), ext_id, pub_id, new_hash, attr, crossref_status or "linked"),
    )
    return pub_id, "inserted"


def pause_ingestion_job(job_id: str) -> None:
    _PAUSED_JOBS.add(job_id)


async def run_openalex_ingestion(
    *,
    target_works: int = 1000,
    verify_crossref_sample: int = 25,
    verify_ror_sample: int = 15,
    resume_job_id: str | None = None,
) -> dict[str, Any]:
    """Execute balanced, idempotent real-data ingestion across all 12 NEXUS domains."""
    settings = get_settings()
    oa = OpenAlexRealClient()
    cr = CrossrefVerifier()
    ror = RorRealClient()

    job_id = resume_job_id or str(uuid.uuid4())
    _PAUSED_JOBS.discard(job_id)

    counters: dict[str, Any] = {
        "retrieved": 0,
        "inserted_publications": 0,
        "updated_publications": 0,
        "duplicates": 0,
        "inserted_researchers": 0,
        "inserted_institutions": 0,
        "crossref_verified": 0,
        "crossref_checked": 0,
        "ror_enriched": 0,
        "rejected": 0,
        "api_failures": 0,
        "pages_processed": 0,
        "domain_counts": {},
    }

    with psycopg.connect(settings.DATABASE_URL, row_factory=dict_row) as conn:
        _ensure_external_sources(conn)
        if resume_job_id:
            prev = conn.execute("SELECT counters FROM import_jobs WHERE id = %s", (job_id,)).fetchone()
            if prev and prev["counters"]:
                counters.update(prev["counters"])
            conn.execute("UPDATE import_jobs SET status = 'running', error = NULL WHERE id = %s", (job_id,))
        else:
            conn.execute(
                """
                INSERT INTO import_jobs (id, source, type, params, status, counters, "startedAt", "createdAt")
                VALUES (%s, 'openalex', 'balanced_taxonomy_works', %s::jsonb, 'running', %s::jsonb, NOW(), NOW())
                """,
                (
                    job_id,
                    json.dumps({"target_works": target_works, "domains": len(BALANCED_DOMAIN_QUERIES)}),
                    json.dumps(counters),
                ),
            )
        conn.commit()

    per_domain_target = max(10, (target_works + len(BALANCED_DOMAIN_QUERIES) - 1) // len(BALANCED_DOMAIN_QUERIES))
    status = "completed"
    err_msg: str | None = None

    try:
        async with httpx.AsyncClient(timeout=20.0) as http_client:
            with psycopg.connect(settings.DATABASE_URL, row_factory=dict_row) as conn:
                for domain_slug, query in BALANCED_DOMAIN_QUERIES:
                    if job_id in _PAUSED_JOBS:
                        status = "paused"
                        break
                    if counters["inserted_publications"] >= target_works:
                        break

                    domain_inserted = int(counters["domain_counts"].get(domain_slug, 0))
                    cursor = "*"
                    pages_for_domain = 0
                    while domain_inserted < per_domain_target and counters["inserted_publications"] < target_works and pages_for_domain < 3:
                        if job_id in _PAUSED_JOBS:
                            status = "paused"
                            break
                        works, next_cursor = await oa.fetch_works_page(
                            http_client,
                            query=query,
                            cursor=cursor,
                            per_page=100,
                        )
                        counters["pages_processed"] += 1
                        pages_for_domain += 1
                        if not works:
                            if next_cursor is None:
                                counters["api_failures"] += 1
                            break

                        counters["retrieved"] += len(works)
                        for w in works:
                            if domain_inserted >= per_domain_target or counters["inserted_publications"] >= target_works:
                                break
                            lead = w["authorships"][0]
                            inst_id: str | None = None
                            if lead.get("institution"):
                                ror_data = None
                                if lead["institution"].get("ror") and counters["ror_enriched"] < verify_ror_sample:
                                    ror_data = await ror.fetch_by_ror_id(http_client, lead["institution"]["ror"])
                                    if ror_data:
                                        counters["ror_enriched"] += 1
                                before_inst = conn.execute("SELECT count(*) AS c FROM institutions").fetchone()["c"]
                                inst_id = _upsert_institution(conn, lead["institution"], ror_data=ror_data)
                                after_inst = conn.execute("SELECT count(*) AS c FROM institutions").fetchone()["c"]
                                if after_inst > before_inst:
                                    counters["inserted_institutions"] += 1

                            rp_id, rp_new = _upsert_researcher(conn, lead, inst_id, w["topics"])
                            if rp_new:
                                counters["inserted_researchers"] += 1

                            cr_status: str | None = None
                            if w.get("doi") and counters["crossref_checked"] < verify_crossref_sample:
                                cr_res = await cr.verify_doi(http_client, w["doi"], expected_title=w["title"])
                                counters["crossref_checked"] += 1
                                cr_status = cr_res["status"]
                                if cr_res["verified"]:
                                    counters["crossref_verified"] += 1

                            _, action = _upsert_publication(conn, w, rp_id, crossref_status=cr_status)
                            if action == "inserted":
                                counters["inserted_publications"] += 1
                                domain_inserted += 1
                            elif action == "updated":
                                counters["updated_publications"] += 1
                            else:
                                counters["duplicates"] += 1

                        counters["domain_counts"][domain_slug] = domain_inserted
                        conn.execute(
                            'UPDATE import_jobs SET counters = %s::jsonb WHERE id = %s',
                            (json.dumps(counters), job_id),
                        )
                        conn.commit()

                        if not next_cursor:
                            break
                        cursor = next_cursor
                        await asyncio.sleep(0.15)
    except Exception as exc:
        status = "partial" if counters["inserted_publications"] > 0 else "failed"
        err_msg = str(exc)[:300]
        logger.error("ingestion_run_error", job_id=job_id, error=err_msg)

    with psycopg.connect(settings.DATABASE_URL, row_factory=dict_row) as conn:
        conn.execute(
            'UPDATE import_jobs SET status = %s, counters = %s::jsonb, "finishedAt" = NOW(), error = %s WHERE id = %s',
            (status, json.dumps(counters), err_msg, job_id),
        )
        conn.commit()

    return {"job_id": job_id, "status": status, "counters": counters, "error": err_msg}
