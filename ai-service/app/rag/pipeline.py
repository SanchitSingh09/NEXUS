from __future__ import annotations

import asyncio
import hashlib
import json
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from app.config import get_settings
from app.core.logging import get_logger
from app.llm.factory import get_llm_client
from app.rag.evidence import EvidencePack, build_evidence_pack
from app.rag.generator import generate_explanation
from app.rag.prompts import PROMPT_VERSION_G1, PROMPT_VERSION_G2
from app.retrieval.db_loader import get_pg_conn
from app.retrieval.fusion import aggregate_profiles, build_problem_queries, rrf_fuse
from app.retrieval.indexer import index_manager
from app.retrieval.rerank import RerankCandidate, get_reranker
from app.scoring.complementarity import analyze_complementary_expertise, extract_challenge_requirements
from app.scoring.final_score import load_scoring_config, score_candidates
from app.verification.grounding import verify_explanation

logger = get_logger("rag.pipeline")


def _compute_cache_key(
    problem_hash: str,
    profile_hash: str,
    prompt_version: str,
    model: str,
    pipeline_version: str,
) -> str:
    raw = f"{problem_hash}:{profile_hash}:{prompt_version}:{model}:{pipeline_version}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _fetch_problem_row(problem_id: str) -> dict[str, Any] | None:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.id, p.title, p.description, p.urgency::text, p.geography,
                       p.structured, p."updatedAt", d.slug AS domain_slug, d.name AS domain_name
                FROM problems p
                LEFT JOIN domains d ON d.id = p."domainId"
                WHERE p.id = %s
                """,
                (problem_id,),
            )
            row = cur.fetchone()
            return dict(row) if row else None


def _fetch_profile_details(profile_keys: list[tuple[str, str]]) -> dict[str, dict[str, Any]]:
    """Fetch discoverable profile facts + skills from PostgreSQL. Non-discoverable profiles are omitted."""
    if not profile_keys:
        return {}
    r_ids = [pid for pid, ptype in profile_keys if ptype == "researcher"]
    e_ids = [pid for pid, ptype in profile_keys if ptype == "expert"]
    out: dict[str, dict[str, Any]] = {}

    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            if r_ids:
                cur.execute(
                    """
                    SELECT rp.id, 'researcher' AS profile_type, rp.title, rp.department,
                           rp.availability::text, rp.languages, rp.discoverable,
                           rp."contentHash" AS content_hash, u."deletedAt" AS deleted_at,
                           u."fullName" AS display_name, inst.name AS institution_name
                    FROM researcher_profiles rp
                    JOIN users u ON u.id = rp."userId"
                    LEFT JOIN institutions inst ON inst.id = rp."institutionId"
                    WHERE rp.id = ANY(%s) AND rp.discoverable = true AND u."deletedAt" IS NULL
                    """,
                    (r_ids,),
                )
                for row in cur.fetchall():
                    out[row["id"]] = dict(row)

            if e_ids:
                cur.execute(
                    """
                    SELECT ep.id, 'expert' AS profile_type, ep."jobTitle" AS job_title,
                           ep."industrySector" AS industry_sector, ep.availability::text,
                           ep."engagementTypes"::text[] AS engagement_types, ep.languages,
                           ep.discoverable, ep."contentHash" AS content_hash,
                           u."deletedAt" AS deleted_at, u."fullName" AS display_name,
                           inst.name AS institution_name
                    FROM expert_profiles ep
                    JOIN users u ON u.id = ep."userId"
                    LEFT JOIN institutions inst ON inst.id = ep."institutionId"
                    WHERE ep.id = ANY(%s) AND ep.discoverable = true AND u."deletedAt" IS NULL
                    """,
                    (e_ids,),
                )
                for row in cur.fetchall():
                    out[row["id"]] = dict(row)

            all_ids = list(out.keys())
            if all_ids:
                cur.execute(
                    """
                    SELECT ps."profileId", sk.name, ps.level
                    FROM profile_skills ps
                    JOIN skills sk ON sk.id = ps."skillId"
                    WHERE ps."profileId" = ANY(%s)
                    """,
                    (all_ids,),
                )
                for srow in cur.fetchall():
                    pid = srow["profileId"]
                    if pid in out:
                        out[pid].setdefault("profile_skills", []).append(
                            {"name": srow["name"], "level": int(srow["level"] or 3)}
                        )
    return out


def _fetch_chunk_texts(chunk_ids: list[str]) -> dict[str, dict[str, Any]]:
    if not chunk_ids:
        return {}
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT chunk_id, text, "sourceType"::text AS source_type, "entityId" AS source_id, year
                FROM chunks
                WHERE chunk_id = ANY(%s)
                """,
                (chunk_ids,),
            )
            return {r["chunk_id"]: dict(r) for r in cur.fetchall()}


def _build_problem_structure(problem_row: dict[str, Any]) -> tuple[dict[str, Any], str]:
    structured = problem_row.get("structured") or {}
    ai_sug = structured.get("ai_suggestion") if isinstance(structured, dict) else {}
    if not isinstance(ai_sug, dict):
        ai_sug = {}
    req_skills = ai_sug.get("required_skills") or []
    ps = {
        "title": problem_row.get("title", ""),
        "domain": problem_row.get("domain_slug") or ai_sug.get("domain") or "",
        "summary": problem_row.get("description", "")[:500],
        "required_skills": req_skills,
        "desired_outcome": ai_sug.get("desired_outcome", ""),
        "urgency": problem_row.get("urgency", "medium"),
    }
    phash = hashlib.sha256(json.dumps(ps, sort_keys=True).encode("utf-8")).hexdigest()[:16]
    return ps, phash


def _cache_get(key: str) -> dict[str, Any] | None:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT value FROM explanation_cache WHERE key = %s", (key,))
            row = cur.fetchone()
            if not row:
                return None
            cur.execute("UPDATE explanation_cache SET " + '"hitCount" = "hitCount" + 1 WHERE key = %s', (key,))
            conn.commit()
            return row["value"] if isinstance(row["value"], dict) else json.loads(row["value"])


def _cache_put(key: str, value: dict[str, Any]) -> None:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO explanation_cache (key, value, "createdAt", "hitCount")
                VALUES (%s, %s::jsonb, NOW(), 0)
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "createdAt" = NOW()
                """,
                (key, json.dumps(value)),
            )
        conn.commit()


def _upsert_match_row(
    *,
    problem_id: str,
    profile_id: str,
    profile_type: str,
    score: float,
    score_breakdown: dict[str, Any],
    rationale: dict[str, Any] | None,
    evidence: list[dict[str, Any]],
    explanation_status: str,
    pipeline_version: str,
    problem_hash: str,
    profile_hash: str,
    rank_at_creation: int,
    ttl_days: int,
) -> str:
    expires_at = datetime.now(timezone.utc) + timedelta(days=ttl_days)
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, score, rationale, evidence, status::text
                FROM matches
                WHERE "problemId" = %s AND "profileId" = %s AND "profileType" = %s::"ProfileType"
                """,
                (problem_id, profile_id, profile_type),
            )
            prev = cur.fetchone()
            if prev:
                cur.execute(
                    """
                    INSERT INTO match_history (
                        id, "matchId", "problemId", "profileId", "profileType",
                        "previousScore", "previousRationale", "previousEvidence", "previousStatus", "replacedAt"
                    )
                    VALUES (%s, %s, %s, %s, %s::"ProfileType", %s, %s::jsonb, %s::jsonb, %s::"MatchStatus", NOW())
                    """,
                    (
                        str(uuid.uuid4()),
                        prev["id"],
                        problem_id,
                        profile_id,
                        profile_type,
                        float(prev["score"]),
                        json.dumps(prev["rationale"]) if prev["rationale"] is not None else None,
                        json.dumps(prev["evidence"]) if prev["evidence"] is not None else None,
                        prev["status"],
                    ),
                )
                match_id = prev["id"]
                cur.execute(
                    """
                    UPDATE matches
                    SET score = %s,
                        "scoreBreakdown" = %s::jsonb,
                        rationale = %s::jsonb,
                        evidence = %s::jsonb,
                        "explanationStatus" = %s::"ExplanationStatus",
                        "pipelineVersion" = %s,
                        "problemHash" = %s,
                        "profileHash" = %s,
                        "rankAtCreation" = %s,
                        "expiresAt" = %s,
                        status = 'suggested'::"MatchStatus",
                        "updatedAt" = NOW()
                    WHERE id = %s
                    """,
                    (
                        score,
                        json.dumps(score_breakdown),
                        json.dumps(rationale) if rationale is not None else None,
                        json.dumps(evidence),
                        explanation_status,
                        pipeline_version,
                        problem_hash,
                        profile_hash,
                        rank_at_creation,
                        expires_at,
                        match_id,
                    ),
                )
            else:
                match_id = str(uuid.uuid4())
                cur.execute(
                    """
                    INSERT INTO matches (
                        id, "problemId", "profileId", "profileType", score, "scoreBreakdown",
                        rationale, evidence, "explanationStatus", "pipelineVersion",
                        "problemHash", "profileHash", status, "createdBy",
                        "rankAtCreation", "expiresAt", "createdAt", "updatedAt"
                    )
                    VALUES (
                        %s, %s, %s, %s::"ProfileType", %s, %s::jsonb,
                        %s::jsonb, %s::jsonb, %s::"ExplanationStatus", %s,
                        %s, %s, 'suggested'::"MatchStatus", 'system'::"MatchCreatedBy",
                        %s, %s, NOW(), NOW()
                    )
                    """,
                    (
                        match_id,
                        problem_id,
                        profile_id,
                        profile_type,
                        score,
                        json.dumps(score_breakdown),
                        json.dumps(rationale) if rationale is not None else None,
                        json.dumps(evidence),
                        explanation_status,
                        pipeline_version,
                        problem_hash,
                        profile_hash,
                        rank_at_creation,
                        expires_at,
                    ),
                )
        conn.commit()
    return match_id


class MatchRunManager:
    def __init__(self) -> None:
        self._runs: dict[str, dict[str, Any]] = {}
        self._queues: dict[str, list[asyncio.Queue[dict[str, Any]]]] = {}

    def _emit(self, run_id: str, event: str, data: dict[str, Any]) -> None:
        payload = {"event": event, "data": data}
        for q in self._queues.get(run_id, []):
            q.put_nowait(payload)

    def subscribe(self, run_id: str) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        self._queues.setdefault(run_id, []).append(q)
        return q

    def unsubscribe(self, run_id: str, q: asyncio.Queue[dict[str, Any]]) -> None:
        qs = self._queues.get(run_id, [])
        if q in qs:
            qs.remove(q)

    def get_status(self, run_id: str) -> dict[str, Any] | None:
        if run_id in self._runs:
            return self._runs[run_id]
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, "problemId", status::text, "startedAt", "finishedAt", params, stats, error
                    FROM match_runs WHERE id = %s
                    """,
                    (run_id,),
                )
                row = cur.fetchone()
                if not row:
                    return None
                return {
                    "run_id": row["id"],
                    "problem_id": row["problemId"],
                    "status": row["status"],
                    "progress": {"stage": row["status"], "done": 0, "total": 0},
                    "partial_results": [],
                    "stats": row["stats"] or {},
                    "error": row["error"],
                }

    def start_run(
        self,
        *,
        problem_id: str,
        requested_by: str,
        k: int = 8,
        filters: dict[str, Any] | None = None,
        force_refresh: bool = False,
        idempotency_key: str | None = None,
        rerank_strategy: str | None = None,
        generation_variant: str = "g1",
    ) -> str:
        if idempotency_key:
            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        'SELECT id FROM match_runs WHERE "problemId" = %s AND "idempotencyKey" = %s',
                        (problem_id, idempotency_key),
                    )
                    existing = cur.fetchone()
                    if existing:
                        return str(existing["id"])

        run_id = str(uuid.uuid4())
        params = {
            "k": k,
            "filters": filters or {},
            "force_refresh": force_refresh,
            "rerank_strategy": rerank_strategy or get_settings().RERANK_STRATEGY,
            "generation_variant": generation_variant,
            "pipeline_version": get_settings().MATCH_PIPELINE_VERSION,
        }
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO match_runs (id, "problemId", "requestedBy", status, "idempotencyKey", "startedAt", params)
                    VALUES (%s, %s, %s, 'queued'::"MatchRunStatus", %s, NOW(), %s::jsonb)
                    """,
                    (run_id, problem_id, requested_by, idempotency_key, json.dumps(params)),
                )
            conn.commit()

        self._runs[run_id] = {
            "run_id": run_id,
            "problem_id": problem_id,
            "status": "queued",
            "progress": {"stage": "queued", "done": 0, "total": k},
            "partial_results": [],
            "stats": {},
            "error": None,
        }
        asyncio.create_task(self._execute_run(run_id, problem_id, k, filters or {}, force_refresh, params))
        return run_id

    async def _execute_run(
        self,
        run_id: str,
        problem_id: str,
        k: int,
        filters: dict[str, Any],
        force_refresh: bool,
        params: dict[str, Any],
    ) -> None:
        settings = get_settings()
        t_start = time.perf_counter()
        timings: dict[str, float] = {}
        stats: dict[str, Any] = {
            "candidates": 0,
            "reranked": False,
            "generated": 0,
            "verified_claims": 0,
            "dropped_claims": 0,
            "dropped_claim_details": [],
            "cache_hits": 0,
            "llm_unavailable": False,
            "timings_ms": timings,
            "models": {
                "embedding": settings.EMBEDDING_MODEL_NAME,
                "reranker": settings.RERANK_MODEL_NAME,
                "llm": settings.LLM_MODEL,
                "nli": settings.NLI_MODEL_NAME,
            },
        }
        state = self._runs[run_id]
        state["status"] = "running"

        try:
            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute('UPDATE match_runs SET status = \'running\'::"MatchRunStatus" WHERE id = %s', (run_id,))
                conn.commit()

            problem_row = _fetch_problem_row(problem_id)
            if not problem_row:
                raise ValueError("Problem not found")

            store = index_manager.stores.get("profiles")
            bm25 = index_manager.bm25.get("profiles")
            if store is None or getattr(store, "stale", False) or bm25 is None:
                index_manager.load_all()
                store = index_manager.stores.get("profiles")
                bm25 = index_manager.bm25.get("profiles")
            if store is None or getattr(store, "stale", False) or bm25 is None:
                raise RuntimeError("INDEX_STALE: Vector index is stale or missing; rebuild queued")

            # Stage 1: Retrieve
            state["progress"] = {"stage": "retrieving", "done": 0, "total": k}
            self._emit(run_id, "stage", {"stage": "Searching the knowledge index"})
            t_ret = time.perf_counter()
            problem_structure, problem_hash = _build_problem_structure(problem_row)
            queries = build_problem_queries(problem_row)
            ranked_lists: list[list[tuple[str, float, dict[str, Any], list[str]]]] = []
            is_sem: list[bool] = []
            flt = dict(filters)
            flt.setdefault("exclude_closed", True)

            for q_text in queries:
                qvec = index_manager.embedder.embed_query(q_text)
                vres = store.search(qvec, k=60, flt=flt)
                ranked_lists.append([(h.chunk_id, h.score, h.metadata, []) for h in vres.hits])
                is_sem.append(True)
                bres = bm25.search(q_text, k=60, flt=flt)
                ranked_lists.append([(h.chunk_id, h.score, h.metadata, h.matched_terms) for h in bres])
                is_sem.append(False)

            fused = rrf_fuse(ranked_lists, k=settings.RRF_K, is_semantic=is_sem)
            agg_profiles = aggregate_profiles(fused)[: settings.RERANK_CANDIDATES]
            timings["retrieve_ms"] = round((time.perf_counter() - t_ret) * 1000, 2)
            stats["candidates"] = len(agg_profiles)

            if not agg_profiles:
                state["status"] = "done"
                self._emit(run_id, "done", {"results": [], "stats": stats})
                return

            all_chunk_ids = [ch.chunk_id for ap in agg_profiles for ch in ap.supporting_chunks]
            chunk_texts = _fetch_chunk_texts(all_chunk_ids)

            # Stage 2: Rerank
            state["progress"] = {"stage": "reranking", "done": 0, "total": len(agg_profiles)}
            self._emit(run_id, "stage", {"stage": "Ranking candidates"})
            t_rerank = time.perf_counter()
            rerank_cands = [
                RerankCandidate(
                    profile_id=ap.profile_id,
                    profile_type=ap.profile_type,
                    fused_score=ap.score,
                    chunks=[
                        {
                            "chunk_id": ch.chunk_id,
                            "score": ch.semantic_score or ch.fused_score,
                            "text": chunk_texts.get(ch.chunk_id, {}).get("text", ""),
                            "metadata": {
                                "source_type": chunk_texts.get(ch.chunk_id, {}).get("source_type", "profile"),
                                "source_id": chunk_texts.get(ch.chunk_id, {}).get("source_id", ""),
                                "year": chunk_texts.get(ch.chunk_id, {}).get("year"),
                            },
                        }
                        for ch in ap.supporting_chunks
                    ],
                    metadata=ap.supporting_chunks[0].metadata if ap.supporting_chunks else {},
                )
                for ap in agg_profiles
            ]
            llm_client = get_llm_client()
            reranker = get_reranker(
                str(params["rerank_strategy"]),
                model_name=settings.RERANK_MODEL_NAME,
                max_length=settings.RERANK_MAX_LENGTH,
                agg_mode=settings.RERANK_AGG_MODE,
                llm=llm_client,
            )
            reranked_list, did_fallback = await reranker.rerank(
                queries[0],
                rerank_cands,
                problem_structure=problem_structure,
                time_budget_s=settings.RERANK_TIME_BUDGET_S,
            )
            timings["rerank_ms"] = round((time.perf_counter() - t_rerank) * 1000, 2)
            stats["reranked"] = (not did_fallback) and (str(params["rerank_strategy"]) != "none")

            # Stage 3: Final Score + DB Discoverability Check
            prof_details = _fetch_profile_details([(rc.profile_id, rc.profile_type) for rc in reranked_list])
            scoring_cfg = load_scoring_config(settings.SCORING_CONFIG_PATH)
            score_inputs = []
            for rc in reranked_list:
                pdet = prof_details.get(rc.profile_id)
                if not pdet:
                    continue  # non-discoverable or deleted
                years = [int(ch["metadata"]["year"]) for ch in rc.chunks if ch.get("metadata", {}).get("year")]
                score_inputs.append(
                    {
                        "profile_id": rc.profile_id,
                        "profile_type": rc.profile_type,
                        "rerank_score": rc.rerank_score,
                        "semantic_score": max(
                            [float(ch.get("score", 0.0)) for ch in rc.chunks] or [rc.fused_score]
                        ),
                        "availability": pdet.get("availability", "open"),
                        "profile_skills": pdet.get("profile_skills", []),
                        "years": years,
                        "chunks": rc.chunks,
                        "profile_row": pdet,
                    }
                )

            challenge_reqs = extract_challenge_requirements(problem_row, problem_structure)
            scored = score_candidates(
                score_inputs,
                required_skills=challenge_reqs.get("required_skills") or [],
                required_areas=challenge_reqs.get("distinct_facets") or [],
                urgency=str(problem_row.get("urgency", "medium")),
                config=scoring_cfg,
            )[:k]
            scored, uncovered_reqs = analyze_complementary_expertise(challenge_reqs, scored)
            stats["uncovered_requirements"] = uncovered_reqs
            stats["scoring_version"] = scoring_cfg.get("version", "v2.0")

            # Stage 4: Package + Generate + Verify concurrently
            state["progress"] = {"stage": "generating", "done": 0, "total": len(scored)}
            self._emit(run_id, "stage", {"stage": "Checking evidence"})
            llm_ok, _ = await llm_client.health_check()
            stats["llm_unavailable"] = not llm_ok
            stats["quota_exhausted"] = False
            quota_exhausted_flag = False
            sem_lock = asyncio.Semaphore(settings.LLM_MAX_CONCURRENCY)
            gen_variant = str(params.get("generation_variant", "g1"))
            prompt_ver = PROMPT_VERSION_G2 if gen_variant == "g2" else PROMPT_VERSION_G1

            async def _process_one(rank_idx: int, cand: dict[str, Any]) -> dict[str, Any] | None:
                nonlocal quota_exhausted_flag
                p_row = cand["profile_row"]
                pack: EvidencePack | None = build_evidence_pack(
                    p_row,
                    cand["chunks"],
                    required_skills=problem_structure.get("required_skills"),
                    embedder=index_manager.embedder,
                )
                if pack is None:
                    return None

                ev_payload = [
                    {
                        "id": e.id,
                        "chunk_id": e.chunk_id,
                        "source_type": e.source_type,
                        "source_id": e.source_id,
                        "year": e.year,
                        "display_label": e.display_label,
                        "text_snippet": e.text,
                        "similarity": e.similarity,
                    }
                    for e in pack.evidence
                ]
                facts_payload = [{"id": f.id, "label": f.label, "text": f.text} for f in pack.facts]

                cache_key = _compute_cache_key(
                    problem_hash,
                    pack.profile_hash,
                    prompt_ver,
                    settings.LLM_MODEL,
                    settings.MATCH_PIPELINE_VERSION,
                )
                rationale_json: dict[str, Any] | None = None
                expl_status = "not_generated"

                if not force_refresh:
                    cached = _cache_get(cache_key)
                    if cached is not None:
                        stats["cache_hits"] += 1
                        rationale_json = cached.get("rationale")
                        expl_status = cached.get("explanation_status", "generated")

                if rationale_json is None:
                    if quota_exhausted_flag:
                        expl_status = "generation_failed"
                        rationale_json = {
                            "facts": facts_payload,
                            "error_category": "PROVIDER_QUOTA_EXHAUSTED",
                            "retryable": False,
                            "attempt_count": 0,
                            "last_attempt_at": datetime.now(timezone.utc).isoformat(),
                            "content_fingerprint": cache_key,
                        }
                    elif not llm_ok or (time.perf_counter() - t_start) > settings.MATCH_TOTAL_BUDGET_S:
                        expl_status = "not_generated"
                    else:
                        async with sem_lock:
                            if quota_exhausted_flag:
                                expl_status = "generation_failed"
                                rationale_json = {
                                    "facts": facts_payload,
                                    "error_category": "PROVIDER_QUOTA_EXHAUSTED",
                                    "retryable": False,
                                    "attempt_count": 0,
                                    "last_attempt_at": datetime.now(timezone.utc).isoformat(),
                                    "content_fingerprint": cache_key,
                                }
                            else:
                                gen_out = await generate_explanation(
                                    llm_client,
                                    problem_structure,
                                    pack,
                                    variant=gen_variant,
                                    timeout=25.0,
                                )
                                if gen_out.status == "generation_failed" or gen_out.explanation is None:
                                    expl_status = "generation_failed"
                                    if gen_out.error_category == "PROVIDER_QUOTA_EXHAUSTED":
                                        quota_exhausted_flag = True
                                        stats["quota_exhausted"] = True
                                    next_retry_at = (
                                        (datetime.now(timezone.utc) + timedelta(seconds=float(gen_out.retry_after_s))).isoformat()
                                        if gen_out.retryable and gen_out.retry_after_s
                                        else None
                                    )
                                    rationale_json = {
                                        "facts": facts_payload,
                                        "error_category": gen_out.error_category or "UNKNOWN_INTERNAL_ERROR",
                                        "retryable": gen_out.retryable,
                                        "attempt_count": gen_out.attempt_count,
                                        "last_attempt_at": datetime.now(timezone.utc).isoformat(),
                                        "next_retry_at": next_retry_at,
                                        "content_fingerprint": cache_key,
                                    }
                                else:
                                    ver = verify_explanation(
                                        gen_out.explanation,
                                        pack.id_to_text,
                                        embedder=index_manager.embedder,
                                        semantic_threshold=settings.SEMANTIC_SUPPORT_THRESHOLD,
                                        nli_threshold=settings.NLI_ENTAILMENT_THRESHOLD,
                                        use_nli=True,
                                        nli_model_name=settings.NLI_MODEL_NAME,
                                    )
                                    expl_status = ver.explanation_status
                                    stats["generated"] += 1
                                    stats["verified_claims"] += len(ver.surviving_claims)
                                    stats["dropped_claims"] += len(ver.dropped_claims)
                                    for dc in ver.dropped_claims:
                                        stats["dropped_claim_details"].append(
                                            {"profile_id": pack.profile_id, "claim": dc.claim, "reason": dc.drop_reason}
                                        )
                                    rationale_json = {
                                        **ver.explanation.model_dump(),
                                        "facts": facts_payload,
                                        "content_fingerprint": cache_key,
                                        "verification": [
                                            {
                                                "claim": r.claim.get("text"),
                                                "passed": r.passed,
                                                "semantic_score": r.semantic_score,
                                                "entailment_score": r.entailment_score,
                                                "drop_reason": r.drop_reason,
                                            }
                                            for r in ver.all_records
                                        ],
                                    }
                                    if expl_status in ("generated", "low_evidence"):
                                        _cache_put(cache_key, {"rationale": rationale_json, "explanation_status": expl_status})

                if rationale_json is None:
                    rationale_json = {"facts": facts_payload}

                match_id = _upsert_match_row(
                    problem_id=problem_id,
                    profile_id=pack.profile_id,
                    profile_type=pack.profile_type,
                    score=cand["final_score"],
                    score_breakdown=cand["score_breakdown"],
                    rationale=rationale_json,
                    evidence=ev_payload,
                    explanation_status=expl_status,
                    pipeline_version=settings.MATCH_PIPELINE_VERSION,
                    problem_hash=problem_hash,
                    profile_hash=pack.profile_hash,
                    rank_at_creation=rank_idx + 1,
                    ttl_days=settings.MATCH_TTL_DAYS,
                )
                item = {
                    "match_id": match_id,
                    "profile_id": pack.profile_id,
                    "profile_type": pack.profile_type,
                    "display_name": p_row.get("display_name"),
                    "institution_name": p_row.get("institution_name"),
                    "score": cand["final_score"],
                    "score_breakdown": cand["score_breakdown"],
                    "rationale": rationale_json,
                    "evidence": ev_payload,
                    "explanation_status": expl_status,
                    "reranked": stats["reranked"],
                }
                state["partial_results"].append(item)
                state["progress"]["done"] += 1
                self._emit(run_id, "explanation_ready", item)
                return item

            t_gen = time.perf_counter()
            self._emit(run_id, "stage", {"stage": "Writing explanations"})
            tasks = [_process_one(idx, c) for idx, c in enumerate(scored)]
            await asyncio.gather(*tasks)
            timings["generate_verify_ms"] = round((time.perf_counter() - t_gen) * 1000, 2)
            timings["total_ms"] = round((time.perf_counter() - t_start) * 1000, 2)

            final_status = "partial" if stats["llm_unavailable"] else "done"
            state["status"] = final_status
            state["stats"] = stats
            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE match_runs
                        SET status = %s::"MatchRunStatus", "finishedAt" = NOW(), stats = %s::jsonb
                        WHERE id = %s
                        """,
                        (final_status, json.dumps(stats), run_id),
                    )
                conn.commit()
            self._emit(run_id, "done", {"status": final_status, "stats": stats})
        except Exception as exc:
            logger.error("match_run_failed", run_id=run_id, error=str(exc))
            state["status"] = "failed"
            state["error"] = str(exc)
            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE match_runs
                        SET status = 'failed'::"MatchRunStatus", "finishedAt" = NOW(), error = %s
                        WHERE id = %s
                        """,
                        (str(exc)[:500], run_id),
                    )
                conn.commit()
            self._emit(run_id, "error", {"error": str(exc)})


match_run_manager = MatchRunManager()
