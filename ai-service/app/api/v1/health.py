from fastapi import APIRouter

from app.llm.factory import get_llm_client
from app.models.registry import registry

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health():
    return {"status": "ok", "service": "nexus-ai-service"}


@router.get("/ready")
async def ready():
    llm_ok, llm_model = await get_llm_client().health_check()
    return {
        "status": "ready" if registry.loaded else "loading",
        "models_loaded": registry.loaded,
        "load_time_seconds": registry.load_time_seconds,
        "attention_model": registry.attention_model_name or None,
        "embedding_model": registry.embedding_model_name or None,
        "tokenizers": {k: v[0] for k, v in registry.tokenizers.items()},
        "llm_reachable": llm_ok,
        "llm_model": llm_model,
        "error": registry.load_error,
    }
