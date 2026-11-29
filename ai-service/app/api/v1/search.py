import hashlib
import json
import time
from typing import Any, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.config import get_settings
from app.core.errors import AIServiceError
from app.core.logging import get_logger
from app.core.security import verify_service_token
from app.core.text import normalize_text
from app.schemas.multilingual import MultilingualProcessRequest
from app.services.multilingual_service import detect_language_locally, process_multilingual_text
from app.retrieval.db_loader import fetch_profile_display_map, fetch_public_problems, get_pg_conn
from app.retrieval.fusion import aggregate_profiles, build_problem_queries, rrf_fuse
from app.retrieval.indexer import index_manager
from app.retrieval.provenance import classify_record_provenance, qualitative_match_strength

router = APIRouter(
    prefix="/ai/v1/search",
    tags=["Search"],
    dependencies=[Depends(verify_service_token)],
)
logger = get_logger("api.search")

_SEARCH_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_CACHE_TTL_S = 60.0


class SearchFilters(BaseModel):
    domains: list[str] | None = None
    sdg_tags: list[int] | None = None
    profile_types: list[Literal["researcher", "expert"]] | None = None
    availability: list[Literal["open", "limited", "closed"]] | None = None
    countries: list[str] | None = None
    regions: list[str] | None = None
    min_year: int | None = None
    languages: list[str] | None = None


class ProfileSearchRequest(BaseModel):
    problem_id: str | None = None
    query: str | None = Field(default=None, min_length=3, max_length=2000)
    canonical_query: str | None = Field(default=None, min_length=3, max_length=2000)
    k: int = Field(default=10, ge=1, le=50)
    mode: Literal["semantic", "keyword", "hybrid"] = "hybrid"
    filters: SearchFilters | None = None
    include_evidence: bool = True
    explain: bool = False
    include_demonstration: bool = False
    requester_profile_id: str | None = None


class ProblemSearchRequest(BaseModel):
    query: str = Field(min_length=3, max_length=2000)
    k: int = Field(default=10, ge=1, le=50)


def _highlight_snippet(text: str, terms: list[str], max_len: int = 300) -> tuple[str, list[list[int]]]:
    snippet = text[:max_len]
    highlights: list[list[int]] = []
    low = snippet.lower()
    for term in terms:
        pos = low.find(term.lower())
        if pos != -1:
            highlights.append([pos, pos + len(term)])
    highlights.sort()
    return snippet, highlights


@router.post("/profiles")
async def search_profiles(request: Request, body: ProfileSearchRequest):
    started = time.perf_counter()
    if not body.problem_id and not body.query:
        raise AIServiceError("VALIDATION_ERROR", "Either problem_id or query must be provided", 422)

    store = index_manager.stores["profiles"]
    if getattr(store, "stale", False):
        raise AIServiceError("INDEX_STALE", "Vector index is stale due to model/chunker change; rebuild required.", 503)

    settings = get_settings()
    queries: list[str] = []
    if body.problem_id:
        with get_pg_conn() as conn:
            probs = fetch_public_problems(conn, prob_id=body.problem_id)
        if not probs:
            raise AIServiceError("NOT_FOUND", "Problem not found", 404)
        queries = build_problem_queries(probs[0])
    else:
        raw_q = (body.query or "").strip()
        effective_q = (body.canonical_query or "").strip()
        if not effective_q:
            det = detect_language_locally(raw_q)
            if det.detected_language_code not in ("en", "unknown"):
                ml = await process_multilingual_text(
                    MultilingualProcessRequest(
                        source_text=raw_q,
                        expected_language=det.detected_language_code,
                        target_display_language="en",
                        canonical_language="en",
                    )
                )
                effective_q = ml.canonical_text or raw_q
            else:
                effective_q = raw_q
        norm_q = normalize_text(effective_q).normalized
        if len(norm_q) < 3:
            raise AIServiceError("VALIDATION_ERROR", "Query too short after normalisation", 422)
        queries = [norm_q]

    flt: dict[str, Any] = body.filters.model_dump(exclude_none=True) if body.filters else {}
    # Default: exclude availability = closed unless explicitly overridden
    if "availability" not in flt:
        flt["availability"] = ["open", "limited"]
    if body.requester_profile_id:
        flt["exclude_profile_id"] = body.requester_profile_id

    index_version = getattr(store, "version", 1)
    cache_key = hashlib.sha256(
        json.dumps({"q": queries, "flt": flt, "mode": body.mode, "k": body.k, "v": index_version}, sort_keys=True).encode()
    ).hexdigest()

    if cache_key in _SEARCH_CACHE:
        ts, cached = _SEARCH_CACHE[cache_key]
        if time.time() - ts < _CACHE_TTL_S:
            return cached

    logger.info(
        "search_profiles",
        request_id=getattr(request.state, "request_id", None),
        mode=body.mode,
        k=body.k,
        query_hash=hashlib.sha256(queries[0].encode()).hexdigest()[:16],
        query_len=len(queries[0]),
    )

    ranked_lists: list[list[tuple[str, float, dict[str, Any], list[str]]]] = []
    is_semantic_flags = []
    under_filled = False
    total_candidates = store.count()

    if body.mode in ("semantic", "hybrid"):
        for q_text in queries:
            qvec = index_manager.embedder.embed_query(q_text)
            vres = store.search(qvec, k=50, flt=flt)
            under_filled = under_filled or vres.under_filled
            ranked_lists.append([(h.chunk_id, h.score, h.metadata, []) for h in vres.hits])
            is_semantic_flags.append(True)

    if body.mode in ("keyword", "hybrid"):
        bm_hits = index_manager.bm25["profiles"].search(" ".join(queries), k=50, flt=flt)
        ranked_lists.append([(h.chunk_id, h.score, h.metadata, h.matched_terms) for h in bm_hits])
        is_semantic_flags.append(False)

    fused = rrf_fuse(ranked_lists, k=settings.RRF_K, is_semantic=is_semantic_flags)
    raw_profiles = aggregate_profiles(
        fused,
        min_chunks=settings.LOW_EVIDENCE_MIN_CHUNKS,
        sim_floor=settings.LOW_EVIDENCE_SIM_FLOOR,
    )

    # Apply weak-evidence penalty & minimum relevance threshold so unrelated profiles are excluded
    filtered_profiles = []
    for p in raw_profiles:
        max_sim = max((ch.semantic_score or 0.0 for ch in p.supporting_chunks), default=0.0)
        has_kw = len(p.matched_keywords) > 0
        if body.mode in ("semantic", "hybrid") and max_sim < 0.62 and not has_kw:
            continue
        if p.low_evidence and not has_kw and max_sim < 0.64:
            continue
        penalized_score = round(p.score * (0.72 if p.low_evidence else 1.0), 6)
        p.score = penalized_score
        filtered_profiles.append((p, max_sim))

    filtered_profiles.sort(key=lambda item: (-item[0].score, item[0].profile_id))
    with get_pg_conn() as conn:
        display_map = fetch_profile_display_map(conn, [p.profile_id for p, _ in filtered_profiles])

    chunk_texts = index_manager.chunk_texts["profiles"]
    results = []
    for p, max_sim in filtered_profiles:
        disp = display_map.get(p.profile_id, {})
        prov = classify_record_provenance(
            email=disp.get("_email"),
            orcid=disp.get("orcid"),
            dois=disp.get("pub_dois") or [],
            source_urls=disp.get("pub_urls") or [],
        )
        # Exclude demonstration seed records from verified collaborator recommendations by default
        if not body.include_demonstration and prov["provenance_status"] == "demonstration_seed":
            continue
        if len(results) >= body.k:
            break
        rank_idx = len(results) + 1
        strength = qualitative_match_strength(max_sim if max_sim > 0 else min(0.65, p.score * 20), low_evidence=p.low_evidence)
        supporting = []
        if body.include_evidence:
            for ch in p.supporting_chunks:
                raw_txt = chunk_texts.get(ch.chunk_id, "")
                snip, hl = _highlight_snippet(raw_txt, ch.bm25_terms)
                supporting.append(
                    {
                        "chunk_id": ch.chunk_id,
                        "source_type": ch.metadata.get("source_type", "bio"),
                        "source_id": ch.metadata.get("doc_id", ""),
                        "year": ch.metadata.get("year"),
                        "text_snippet": snip,
                        "highlights": hl,
                        "similarity": ch.semantic_score,
                        "bm25_terms": ch.bm25_terms,
                        **({"semantic_rank": ch.semantic_rank, "bm25_rank": ch.bm25_rank, "fused_score": round(ch.fused_score, 6)} if body.explain else {}),
                    }
                )
        avail_upd = disp.get("availability_updated_at")
        results.append(
            {
                "profile_id": p.profile_id,
                "profile_type": p.profile_type,
                "full_name": disp.get("full_name", "Collaborator"),
                "avatar_url": disp.get("avatar_url"),
                "headline": disp.get("headline"),
                "subtitle": disp.get("subtitle"),
                "institution_name": disp.get("institution_name"),
                "country": disp.get("country"),
                "city": disp.get("city"),
                "availability": disp.get("availability", "open"),
                "availability_updated_at": avail_upd.isoformat() if hasattr(avail_upd, "isoformat") else avail_upd,
                "orcid": disp.get("orcid"),
                "provenance": prov,
                "match_strength": strength,
                "score": p.score,
                "rank": rank_idx,
                "low_evidence": p.low_evidence,
                "supporting_chunks": supporting,
                "matched_keywords": p.matched_keywords,
            }
        )

    took_ms = int((time.perf_counter() - started) * 1000)
    payload = {
        "results": results,
        "meta": {
            "mode": body.mode,
            "k": body.k,
            "took_ms": took_ms,
            "index_version": index_version,
            "embedding_model": settings.EMBEDDING_MODEL_NAME,
            "query_variants_used": len(queries),
            "under_filled": under_filled or len(results) < body.k,
            "no_satisfactory_matches": len(results) == 0,
            "total_candidates": total_candidates,
            "rebuilding": index_manager.rebuilding,
        },
    }
    _SEARCH_CACHE[cache_key] = (time.time(), payload)
    return payload


@router.post("/problems")
async def search_problems(body: ProblemSearchRequest):
    norm_q = normalize_text(body.query).normalized
    qvec = index_manager.embedder.embed_query(norm_q)
    vres = index_manager.stores["problems"].search(qvec, k=body.k)
    return {
        "results": [
            {
                "problem_id": h.metadata.get("doc_id", "").replace("problem:", ""),
                "title": h.metadata.get("title", ""),
                "domain": h.metadata.get("domain"),
                "score": round(h.score, 4),
            }
            for h in vres.hits
        ]
    }


@router.get("/index-info")
async def index_info():
    return {
        "profiles": index_manager.stores["profiles"].info(),
        "problems": index_manager.stores["problems"].info(),
        "last_verify": index_manager.last_verify_report,
        "rebuilding": index_manager.rebuilding,
    }


@router.post("/rebuild")
async def trigger_rebuild(collection: Literal["profiles", "problems", "all"] = "all"):
    out = {}
    if collection in ("profiles", "all"):
        out["profiles"] = index_manager.rebuild_collection("profiles")
    if collection in ("problems", "all"):
        out["problems"] = index_manager.rebuild_collection("problems")
    _SEARCH_CACHE.clear()
    return out


@router.post("/verify")
async def trigger_verify(repair: bool = False):
    return index_manager.verify_consistency(repair=repair)
