from dataclasses import dataclass, field
from typing import Any


@dataclass
class ModelRegistry:
    tokenizers: dict[str, tuple[str, Any]] = field(default_factory=dict)
    attention_model: Any = None
    attention_tokenizer: Any = None
    attention_model_name: str = ""
    embedding_model: Any = None
    embedding_model_name: str = ""
    loaded: bool = False
    load_time_seconds: float = 0.0
    load_error: str | None = None


registry = ModelRegistry()
