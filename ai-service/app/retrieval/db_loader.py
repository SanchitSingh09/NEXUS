from typing import Any

import psycopg
from psycopg.rows import dict_row

from app.config import get_settings


def get_pg_conn() -> psycopg.Connection[dict[str, Any]]:
    return psycopg.connect(get_settings().DATABASE_URL, row_factory=dict_row)


def fetch_discoverable_profile_docs(conn: psycopg.Connection[dict[str, Any]], profile_id: str | None = None) -> list[dict[str, Any]]:
    docs: list[dict[str, Any]] = []
    # Researchers
    r_sql = """
        SELECT rp.id, 'researcher' AS profile_type, rp.title, rp.department, rp.bio,
               rp."researchAreas" AS research_areas, rp.availability::text, rp.languages,
               rp."institutionId" AS institution_id, rp.discoverable,
               inst.country, inst.city,
               COALESCE(array_agg(sk.name) FILTER (WHERE sk.name IS NOT NULL), '{}') AS skills
        FROM researcher_profiles rp
        JOIN users u ON u.id = rp."userId"
        LEFT JOIN institutions inst ON inst.id = rp."institutionId"
        LEFT JOIN profile_skills ps ON ps."profileId" = rp.id AND ps."profileType" = 'researcher'
        LEFT JOIN skills sk ON sk.id = ps."skillId"
        WHERE u."deletedAt" IS NULL AND rp.discoverable = true
    """
    params: list[Any] = []
    if profile_id:
        r_sql += " AND rp.id = %s"
        params.append(profile_id)
    r_sql += " GROUP BY rp.id, inst.country, inst.city"
    docs.extend(conn.execute(r_sql, params).fetchall())

    # Experts
    e_sql = """
        SELECT ep.id, 'expert' AS profile_type, ep."jobTitle" AS job_title, ep."industrySector" AS industry_sector,
               ep.bio, ep."engagementTypes" AS engagement_types, ep.availability::text, ep.languages,
               ep."institutionId" AS institution_id, ep.discoverable,
               inst.country, inst.city,
               COALESCE(array_agg(sk.name) FILTER (WHERE sk.name IS NOT NULL), '{}') AS skills
        FROM expert_profiles ep
        JOIN users u ON u.id = ep."userId"
        LEFT JOIN institutions inst ON inst.id = ep."institutionId"
        LEFT JOIN profile_skills ps ON ps."profileId" = ep.id AND ps."profileType" = 'expert'
        LEFT JOIN skills sk ON sk.id = ps."skillId"
        WHERE u."deletedAt" IS NULL AND ep.discoverable = true
    """
    e_params: list[Any] = []
    if profile_id:
        e_sql += " AND ep.id = %s"
        e_params.append(profile_id)
    e_sql += " GROUP BY ep.id, inst.country, inst.city"
    docs.extend(conn.execute(e_sql, e_params).fetchall())
    return docs


def fetch_discoverable_publications(conn: psycopg.Connection[dict[str, Any]], pub_id: str | None = None, profile_id: str | None = None) -> list[dict[str, Any]]:
    sql = """
        SELECT pub.id, pub."researcherProfileId" AS researcher_profile_id, pub.title, pub.abstract,
               pub.year, pub.venue, pub.keywords,
               rp."institutionId" AS institution_id, rp.availability::text, rp.languages,
               inst.country, inst.city
        FROM publications pub
        JOIN researcher_profiles rp ON rp.id = pub."researcherProfileId"
        JOIN users u ON u.id = rp."userId"
        LEFT JOIN institutions inst ON inst.id = rp."institutionId"
        WHERE u."deletedAt" IS NULL AND rp.discoverable = true
    """
    params: list[Any] = []
    if pub_id:
        sql += " AND pub.id = %s"
        params.append(pub_id)
    if profile_id:
        sql += " AND rp.id = %s"
        params.append(profile_id)
    return conn.execute(sql, params).fetchall()


def fetch_discoverable_projects(conn: psycopg.Connection[dict[str, Any]], proj_id: str | None = None, profile_id: str | None = None) -> list[dict[str, Any]]:
    sql = """
        SELECT pr.id, pr."ownerProfileId" AS owner_profile_id, pr."ownerType"::text AS owner_type,
               pr.title, pr.summary, pr.outcome, pr.year, pr.domain, pr.status::text,
               COALESCE(rp."institutionId", ep."institutionId") AS institution_id,
               COALESCE(rp.availability::text, ep.availability::text) AS availability,
               COALESCE(rp.languages, ep.languages) AS languages,
               inst.country, inst.city
        FROM projects pr
        LEFT JOIN researcher_profiles rp ON pr."ownerType" = 'researcher' AND rp.id = pr."ownerProfileId"
        LEFT JOIN expert_profiles ep ON pr."ownerType" = 'expert' AND ep.id = pr."ownerProfileId"
        LEFT JOIN users u ON u.id = COALESCE(rp."userId", ep."userId")
        LEFT JOIN institutions inst ON inst.id = COALESCE(rp."institutionId", ep."institutionId")
        WHERE u."deletedAt" IS NULL AND COALESCE(rp.discoverable, ep.discoverable, false) = true
    """
    params: list[Any] = []
    if proj_id:
        sql += " AND pr.id = %s"
        params.append(proj_id)
    if profile_id:
        sql += " AND pr.\"ownerProfileId\" = %s"
        params.append(profile_id)
    return conn.execute(sql, params).fetchall()


def fetch_public_problems(conn: psycopg.Connection[dict[str, Any]], prob_id: str | None = None) -> list[dict[str, Any]]:
    sql = """
        SELECT p.id, p.title, p.description, p.subdomain, p.geography, p.stakeholders,
               p."submitterId" AS submitter_id, p.structured,
               d.slug AS domain_slug,
               COALESCE(array_agg(ps."sdgNumber") FILTER (WHERE ps."sdgNumber" IS NOT NULL), '{}') AS sdg_tags
        FROM problems p
        LEFT JOIN domains d ON d.id = p."domainId"
        LEFT JOIN problem_sdgs ps ON ps."problemId" = p.id
        WHERE p.visibility = 'public'
    """
    params: list[Any] = []
    if prob_id:
        sql += " AND p.id = %s"
        params.append(prob_id)
    sql += " GROUP BY p.id, d.slug"
    return conn.execute(sql, params).fetchall()


def fetch_profile_display_map(conn: psycopg.Connection[dict[str, Any]], profile_ids: list[str]) -> dict[str, dict[str, Any]]:
    if not profile_ids:
        return {}
    out: dict[str, dict[str, Any]] = {}
    rows = conn.execute(
        """
        SELECT rp.id, 'researcher' AS profile_type, u."fullName" AS full_name, u."avatarUrl" AS avatar_url,
               u.email AS _email, rp.orcid, rp."updatedAt" AS availability_updated_at,
               rp.title AS headline, rp.department AS subtitle, rp.availability::text, rp."userId" AS user_id,
               inst.name AS institution_name, inst.country, inst.city,
               COALESCE((SELECT array_agg(pub.doi) FROM publications pub WHERE pub."researcherProfileId" = rp.id AND pub.doi IS NOT NULL), '{}') AS pub_dois,
               COALESCE((SELECT array_agg(pub.url) FROM publications pub WHERE pub."researcherProfileId" = rp.id AND pub.url IS NOT NULL), '{}') AS pub_urls
        FROM researcher_profiles rp
        JOIN users u ON u.id = rp."userId"
        LEFT JOIN institutions inst ON inst.id = rp."institutionId"
        WHERE rp.id = ANY(%s)
        UNION ALL
        SELECT ep.id, 'expert' AS profile_type, u."fullName" AS full_name, u."avatarUrl" AS avatar_url,
               u.email AS _email, NULL::text AS orcid, ep."updatedAt" AS availability_updated_at,
               ep."jobTitle" AS headline, ep."industrySector" AS subtitle, ep.availability::text, ep."userId" AS user_id,
               inst.name AS institution_name, inst.country, inst.city,
               '{}'::text[] AS pub_dois,
               '{}'::text[] AS pub_urls
        FROM expert_profiles ep
        JOIN users u ON u.id = ep."userId"
        LEFT JOIN institutions inst ON inst.id = ep."institutionId"
        WHERE ep.id = ANY(%s)
        """,
        (profile_ids, profile_ids),
    ).fetchall()
    for r in rows:
        out[str(r["id"])] = r
    return out


def allocate_faiss_ids(conn: psycopg.Connection[dict[str, Any]], n: int) -> list[int]:
    if n <= 0:
        return []
    conn.execute("CREATE SEQUENCE IF NOT EXISTS chunks_faiss_id_seq")
    conn.execute(
        """
        SELECT setval(
            'chunks_faiss_id_seq',
            GREATEST(COALESCE((SELECT MAX("faissId") FROM chunks), 0), 1),
            true
        )
        """
    )
    rows = conn.execute("SELECT nextval('chunks_faiss_id_seq') AS fid FROM generate_series(1, %s)", (n,)).fetchall()
    return [int(r["fid"]) for r in rows]
