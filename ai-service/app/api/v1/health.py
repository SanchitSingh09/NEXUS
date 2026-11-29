from fastapi import APIRouter, Depends, Query

from app.config import get_settings
from app.core.security import verify_service_token
from app.llm.base import LLMMessage
from app.llm.errors import LLMError, LLMQuotaExhausted
from app.llm.factory import get_llm_client
from app.models.registry import registry
from app.retrieval.indexer import index_manager

router = APIRouter(tags=["Health"])


@router.get("/")
async def root():
    return {
        "service": "nexus-ai-service",
        "status": "ok",
        "docs": "/docs",
        "health": "/health",
        "ready": "/ready",
        "metrics": "/metrics",
        "web_ui": "http://localhost:3000",
    }


@router.get("/health")
async def health():
    return {"status": "ok", "service": "nexus-ai-service"}


@router.get("/ready")
async def ready():
    llm_ok, llm_model = await get_llm_client().health_check()
    prof_store = index_manager.stores["profiles"]
    if index_manager.rebuilding:
        index_state = "rebuilding"
    elif getattr(prof_store, "stale", False):
        index_state = "stale"
    else:
        index_state = "ready"

    return {
        "status": "ready" if registry.loaded else "loading",
        "models_loaded": registry.loaded,
        "load_time_seconds": registry.load_time_seconds,
        "attention_model": registry.attention_model_name or None,
        "embedding_model": registry.embedding_model_name or None,
        "tokenizers": {k: v[0] for k, v in registry.tokenizers.items()},
        "llm_reachable": llm_ok,
        "llm_model": llm_model,
        "index_state": index_state,
        "indexed_chunks": prof_store.count(),
        "error": registry.load_error,
    }


@router.get("/ai/v1/health/inference")
async def inference_health():
    """Verify real model inference capability without exposing credentials or secrets."""
    settings = get_settings()
    llm_ok, llm_model = await get_llm_client().health_check()
    emb_ok = False
    emb_dim = 0
    if registry.embedding_model is not None:
        vec = registry.embedding_model.encode(["Societal challenge inference health check"], normalize_embeddings=True)
        emb_ok = len(vec) == 1 and len(vec[0]) > 0
        emb_dim = len(vec[0]) if emb_ok else 0

    is_gemini = settings.LLM_PROVIDER == "gemini"
    creds_ok = settings.is_gemini_configured if is_gemini else bool(settings.LLM_API_KEY)
    configured_model = settings.GEMINI_MODEL if is_gemini else (llm_model or settings.LLM_MODEL)

    if is_gemini and not creds_ok:
        status = "not_configured"
        mode = "gemini_unconfigured"
    elif is_gemini and not llm_ok:
        status = "degraded"
        mode = "gemini_unreachable"
    elif llm_ok:
        status = "operational"
        mode = "llm_primary"
    elif emb_ok:
        status = "operational"
        mode = "local_semantic_embedding"
    else:
        status = "unavailable"
        mode = "none"

    return {
        "status": status,
        "extraction_mode": mode,
        "embedding_inference_ok": emb_ok,
        "embedding_model": registry.embedding_model_name or settings.EMBEDDING_MODEL_NAME,
        "embedding_dim": emb_dim,
        "llm_provider": settings.LLM_PROVIDER,
        "llm_model": configured_model,
        "llm_reachable": llm_ok,
        "credentials_configured": creds_ok,
    }


@router.get("/ai/v1/health/gemini-diagnostics", dependencies=[Depends(verify_service_token)])
async def gemini_diagnostics(probe: bool = Query(default=False)):
    """Service-authenticated Gemini diagnostic check separating connectivity, text inference, and structured output."""
    settings = get_settings()
    configured = settings.is_gemini_configured
    client = get_llm_client()
    reachable, model_name = await client.health_check() if configured else (False, settings.GEMINI_MODEL)

    basic_text_result: dict[str, object] = {"status": "not_run", "latency_ms": None, "error_code": None}
    structured_result: dict[str, object] = {"status": "not_run", "latency_ms": None, "error_code": None}
    quota_error = False
    error_code: str | None = None
    message: str | None = None
    probe_timeout_s = 50.0

    if not configured:
        error_code = "AI_NOT_CONFIGURED"
        message = "GEMINI_API_KEY is missing or still set to the placeholder value."
    elif probe:
        # Step 1: Minimal basic text inference
        try:
            t_res = await client.generate(
                [LLMMessage(role="user", content="Reply with OK.")],
                max_tokens=16,
                timeout=probe_timeout_s,
            )
            basic_text_result = {
                "status": "passed" if bool(t_res.text.strip()) else "failed",
                "latency_ms": t_res.latency_ms,
                "error_code": None,
            }
        except LLMQuotaExhausted as exc:
            quota_error = True
            error_code = exc.code
            message = exc.message
            basic_text_result = {"status": "failed", "latency_ms": None, "error_code": exc.code}
        except LLMError as exc:
            error_code = exc.code
            message = exc.message
            basic_text_result = {
                "status": "timed_out" if exc.code == "LLM_TIMEOUT" else "failed",
                "latency_ms": None,
                "error_code": exc.code,
            }

        # Step 2: Minimal structured JSON output inference
        if not quota_error:
            try:
                s_res = await client.generate(
                    [LLMMessage(role="user", content='Return JSON: {"ok": true}')],
                    max_tokens=32,
                    json_schema={"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"]},
                    timeout=probe_timeout_s,
                )
                ok = bool(s_res.parsed and s_res.parsed.get("ok") is True)
                structured_result = {
                    "status": "passed" if ok else "failed",
                    "latency_ms": s_res.latency_ms,
                    "error_code": None if ok else "LLM_BAD_OUTPUT",
                }
            except LLMQuotaExhausted as exc:
                quota_error = True
                error_code = exc.code
                message = exc.message
                structured_result = {"status": "failed", "latency_ms": None, "error_code": exc.code}
            except LLMError as exc:
                error_code = error_code or exc.code
                message = message or exc.message
                structured_result = {
                    "status": "timed_out" if exc.code == "LLM_TIMEOUT" else "failed",
                    "latency_ms": None,
                    "error_code": exc.code,
                }

    return {
        "provider": "gemini",
        "sdk": "google-genai",
        "api_key_configured": configured,
        "model_configured": settings.GEMINI_MODEL,
        "model_reported": model_name,
        "connectivity": {"provider_reachable": reachable},
        "basic_text_inference": basic_text_result,
        "structured_output": structured_result,
        "probe_timeout_seconds": probe_timeout_s,
        "quota_error": quota_error,
        "error_code": error_code,
        "message": message,
    }
