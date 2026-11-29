from functools import lru_cache

from app.config import get_settings
from app.llm.base import LLMClient
from app.llm.gemini import GeminiLLMClient
from app.llm.hosted import HostedLLMClient
from app.llm.ollama import OllamaLLMClient


@lru_cache
def get_llm_client() -> LLMClient:
    settings = get_settings()
    if settings.LLM_PROVIDER == "gemini":
        return GeminiLLMClient(
            api_key=settings.GEMINI_API_KEY,
            model=settings.GEMINI_MODEL,
            max_output_tokens=settings.GEMINI_MAX_OUTPUT_TOKENS,
            timeout_ms=settings.GEMINI_REQUEST_TIMEOUT_MS,
            max_concurrency=settings.LLM_MAX_CONCURRENCY,
        )
    if settings.LLM_PROVIDER == "hosted" and settings.LLM_API_KEY:
        return HostedLLMClient(
            base_url=settings.LLM_BASE_URL,
            api_key=settings.LLM_API_KEY,
            model=settings.LLM_MODEL,
            max_concurrency=settings.LLM_MAX_CONCURRENCY,
        )
    return OllamaLLMClient(
        base_url=settings.LLM_BASE_URL,
        model=settings.LLM_MODEL,
        max_concurrency=settings.LLM_MAX_CONCURRENCY,
    )
