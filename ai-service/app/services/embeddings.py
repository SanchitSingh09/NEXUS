import math

from app.config import get_settings
from app.core.errors import AIServiceError
from app.models.loader import load_all_models
from app.models.registry import registry
from app.schemas.analyze import EmbeddingInfoResponse, SimilarityResponse


def get_embedding_info(text: str, include_vector: bool = False) -> EmbeddingInfoResponse:
    settings = get_settings()
    if not text or not text.strip():
        raise AIServiceError("EMPTY_INPUT", "Input text cannot be empty", 422)
    if len(text) > settings.MAX_INPUT_CHARS:
        raise AIServiceError(
            "INPUT_TOO_LONG",
            f"Input exceeds maximum of {settings.MAX_INPUT_CHARS} characters",
            422,
        )

    if not registry.loaded:
        load_all_models()

    model = registry.embedding_model
    tokenizer = model.tokenizer
    max_seq = int(getattr(model, "max_seq_length", 512))
    token_count = len(tokenizer(text, add_special_tokens=True, truncation=False)["input_ids"])
    truncated = token_count > max_seq

    vec = model.encode([text], normalize_embeddings=True)[0]
    norm = round(float(math.sqrt(sum(float(x) * float(x) for x in vec))), 5)
    preview = [round(float(x), 4) for x in vec[:16]] if include_vector else None

    return EmbeddingInfoResponse(
        model=registry.embedding_model_name,
        dimension=len(vec),
        norm=norm,
        token_count=token_count,
        max_seq_length=max_seq,
        truncated=truncated,
        vector_preview=preview,
    )


def compute_similarity(text_a: str, text_b: str) -> SimilarityResponse:
    if not text_a.strip() or not text_b.strip():
        raise AIServiceError("EMPTY_INPUT", "Both text_a and text_b must be non-empty", 422)

    if not registry.loaded:
        load_all_models()

    model = registry.embedding_model
    vecs = model.encode([text_a, text_b], normalize_embeddings=True)
    sim = float(sum(float(a) * float(b) for a, b in zip(vecs[0], vecs[1])))

    return SimilarityResponse(
        model=registry.embedding_model_name,
        cosine_similarity=round(sim, 4),
    )
