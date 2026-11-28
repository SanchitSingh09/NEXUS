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

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
