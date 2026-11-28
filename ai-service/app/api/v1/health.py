from fastapi import APIRouter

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
