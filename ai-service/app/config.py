from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    AI_SERVICE_ENV: str = "development"
    MODEL_CACHE_DIR: str = "./.model_cache"
    ATTENTION_MODEL_NAME: str = "distilbert-base-uncased"
    EMBEDDING_MODEL_NAME: str = "BAAI/bge-small-en-v1.5"
    TOKENIZER_WORDPIECE: str = "bert-base-uncased"
    TOKENIZER_BPE: str = "gpt2"
    TOKENIZER_SENTENCEPIECE: str = "xlm-roberta-base"
    MAX_INPUT_CHARS: int = 5000
    ALLOWED_ORIGINS: str = "http://localhost:3000"
    SERVICE_SHARED_SECRET: str = "nexus-dev-ai-shared-secret-change-me"
    LOG_LEVEL: str = "INFO"
    TORCH_NUM_THREADS: int = 4

    # Phase 2: LLM settings
    LLM_PROVIDER: str = "ollama"  # ollama | hosted
    LLM_MODEL: str = "qwen2.5:3b-instruct"
    LLM_BASE_URL: str = "http://localhost:11434"
    LLM_API_KEY: str = ""
    LLM_TIMEOUT_S: float = 60.0
    LLM_MAX_CONCURRENCY: int = 2
    WEB_API_BASE_URL: str = "http://localhost:3000"
    SKILL_MATCH_HIGH_THRESHOLD: float = 0.78
    SKILL_MATCH_LOW_THRESHOLD: float = 0.65
    SDG_MIN_SIMILARITY: float = 0.15

    # Phase 3: Retrieval & Indexing
    DATABASE_URL: str = "postgresql://sanchitsingh@localhost:5432/nexus_match"
    INDEX_DIR: str = "./.index_store"
    EMBEDDING_CACHE_DIR: str = "./.embedding_cache"
    VECTOR_BACKEND: str = "faiss"  # faiss | chroma
    CHUNKER_NAME: str = "structure_aware"  # fixed_tokens | sentence_window | structure_aware | whole_document
    CHUNKER_VERSION: str = "1.0"
    EMBEDDING_BATCH_SIZE: int = 32
    RRF_K: int = 60
    LOW_EVIDENCE_MIN_CHUNKS: int = 2
    LOW_EVIDENCE_SIM_FLOOR: float = 0.45

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
