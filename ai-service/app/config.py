from pathlib import Path
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
_SVC_ENV = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(_ROOT_ENV), str(_SVC_ENV)),
        env_file_encoding="utf-8",
        extra="ignore",
    )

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
    LLM_PROVIDER: str = "gemini"  # gemini | ollama | hosted
    LLM_MODEL: str = "qwen2.5:3b-instruct"
    LLM_BASE_URL: str = "http://localhost:11434"
    LLM_API_KEY: str = ""
    LLM_TIMEOUT_S: float = 60.0
    LLM_MAX_CONCURRENCY: int = 2

    # Google Gemini Developer API settings (free-tier compatible, server-side only)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.1-flash-lite"
    GEMINI_MAX_OUTPUT_TOKENS: int = 4096
    GEMINI_REQUEST_TIMEOUT_MS: int = 60000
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

    # Phase 4: Reranking, Scoring, RAG & Verification
    RERANK_CANDIDATES: int = 30
    RERANK_STRATEGY: str = "cross_encoder"  # none | cross_encoder | llm | hybrid
    RERANK_MODEL_NAME: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"
    RERANK_MAX_LENGTH: int = 512
    RERANK_TIME_BUDGET_S: float = 4.0
    RERANK_AGG_MODE: str = "max_plus_mean3"  # max | max_plus_mean3
    NLI_MODEL_NAME: str = "cross-encoder/nli-deberta-v3-small"
    NLI_ENTAILMENT_THRESHOLD: float = 0.45
    SEMANTIC_SUPPORT_THRESHOLD: float = 0.48
    MATCH_TOP_N: int = 8
    MATCH_TTL_DAYS: int = 30
    MATCH_PIPELINE_VERSION: str = "v4.0"
    MATCH_TOTAL_BUDGET_S: float = 30.0
    SCORING_CONFIG_PATH: str = "./config/scoring.yaml"

    # Phase 5: Match Assistant Agent
    AGENT_ENABLED: bool = True
    AGENT_IMPL: str = "custom"  # custom | langchain
    AGENT_MAX_STEPS: int = 8
    AGENT_MAX_TOOL_CALLS: int = 12
    AGENT_TIMEOUT_S: float = 60.0
    AGENT_CONTEXT_TOKEN_BUDGET: int = 3000
    TRACE_FULL: bool = False
    AGENT_PIPELINE_VERSION: str = "v5.0"

    # Phase 6: Multi-Agent Team Assembly
    MULTI_AGENT_ENABLED: bool = True
    TEAM_ALLOCATOR: str = "greedy_repair"  # greedy | hungarian | ilp | greedy_repair
    TEAM_MAX_ROUNDS: int = 3
    TEAM_MAX_MESSAGES: int = 200
    TEAM_RUN_TIMEOUT_S: float = 90.0
    TEAM_SCORING_CONFIG_PATH: str = "./config/team_scoring.yaml"
    TEAM_PIPELINE_VERSION: str = "v6.0"

    # Phase 7: Learning from Feedback
    LEARNED_RANKER: str = "off"  # off | shadow | interleave | on
    EXPLORATION_ENABLED: bool = False
    EXPLORATION_EPSILON: float = 0.05
    LEARNING_CONFIG_PATH: str = "./config/learning.yaml"

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]

    @property
    def is_gemini_configured(self) -> bool:
        key = self.GEMINI_API_KEY.strip()
        return bool(key) and key != "REPLACE_WITH_YOUR_GEMINI_API_KEY"


@lru_cache
def get_settings() -> Settings:
    return Settings()
