import hashlib

from fastapi import APIRouter, Depends, Request

from app.config import get_settings
from app.core.errors import AIServiceError
from app.core.logging import get_logger
from app.core.security import verify_service_token
from app.core.text import (
    basic_quality_flags,
    check_length,
    detect_language,
    detect_pii,
    normalize_text,
    split_sentences,
)
from app.models.loader import load_all_models
from app.models.registry import registry
from app.schemas.analyze import (
    AttentionAnalyzeRequest,
    AttentionAnalyzeResponse,
    EmbeddingInfoRequest,
    EmbeddingInfoResponse,
    SimilarityRequest,
    SimilarityResponse,
    TextReportRequest,
    TextReportResponse,
    TokenAnalyzeRequest,
    TokenAnalyzeResponse,
)
from app.services.attention import analyze_attention
from app.services.embeddings import compute_similarity, get_embedding_info
from app.services.tokenization import analyze_tokens

router = APIRouter(
    prefix="/ai/v1/analyze",
    tags=["Analyze"],
    dependencies=[Depends(verify_service_token)],
)
logger = get_logger("api.analyze")


def _log_request(request: Request, endpoint: str, text: str) -> None:
    text_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]
    logger.info(
        "analyze_request",
        request_id=getattr(request.state, "request_id", None),
        endpoint=endpoint,
        text_sha256=text_hash,
        char_length=len(text),
    )


@router.post("/text-report", response_model=TextReportResponse)
async def text_report(request: Request, body: TextReportRequest):
    settings = get_settings()
    if len(body.text) > settings.MAX_INPUT_CHARS * 2:
        raise AIServiceError("INPUT_TOO_LONG", "Input exceeds hard safety cap", 422)
    _log_request(request, "text-report", body.text)

    if not registry.loaded:
        load_all_models()

    norm = normalize_text(body.text)
    sentences = split_sentences(norm.normalized)
    language = detect_language(norm.normalized)
    length = check_length(norm.normalized, registry.attention_tokenizer, 512)
    pii_spans = detect_pii(body.text)
    quality_flags = basic_quality_flags(body.text)

    return TextReportResponse(
        normalized_text=norm.normalized,
        sentences=sentences,
        language=language,
        length=length,
        pii_spans=pii_spans,
        quality_flags=quality_flags,
    )


@router.post("/tokens", response_model=TokenAnalyzeResponse)
async def tokens_endpoint(request: Request, body: TokenAnalyzeRequest):
    _log_request(request, "tokens", body.text)
    return analyze_tokens(body.text, body.tokenizers, body.include_ids)


@router.post("/attention", response_model=AttentionAnalyzeResponse)
async def attention_endpoint(request: Request, body: AttentionAnalyzeRequest):
    _log_request(request, "attention", body.text)
    return analyze_attention(
        body.text,
        layer=body.layer,
        head=body.head,
        max_tokens=body.max_tokens,
        session_id=body.session_id,
    )


@router.post("/embedding-info", response_model=EmbeddingInfoResponse)
async def embedding_info_endpoint(request: Request, body: EmbeddingInfoRequest):
    _log_request(request, "embedding-info", body.text)
    return get_embedding_info(body.text, body.include_vector)


@router.post("/similarity", response_model=SimilarityResponse)
async def similarity_endpoint(request: Request, body: SimilarityRequest):
    _log_request(request, "similarity", body.text_a)
    return compute_similarity(body.text_a, body.text_b)
