from fastapi import APIRouter

from app.models.registry import registry

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health():
    return {"status": "ok", "service": "nexus-ai-service"}


@router.get("/ready")
async def ready():
    return {
        "status": "ready" if registry.loaded else "loading",
        "models_loaded": registry.loaded,
        "load_time_seconds": registry.load_time_seconds,
        "attention_model": registry.attention_model_name or None,
        "embedding_model": registry.embedding_model_name or None,
        "tokenizers": {k: v[0] for k, v in registry.tokenizers.items()},
        "error": registry.load_error,
    }
