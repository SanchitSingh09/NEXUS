from typing import Any, Literal

from pydantic import BaseModel, Field


class NormalizedText(BaseModel):
    original_length: int
    normalized: str
    normalized_length: int
    # offset_map[i] = original character index corresponding to normalized[i]
    offset_map: list[int]
    had_html: bool = False
    stripped_control_chars: int = 0


class Sentence(BaseModel):
    index: int
    text: str
    start: int
    end: int


class LanguageResult(BaseModel):
    code: str
    confidence: float
    is_reliable: bool
    is_transliterated_or_mixed: bool = False


class LengthReport(BaseModel):
    chars: int
    words: int
    tokens: int
    max_tokens: int
    will_truncate: bool
    truncated_at_char: int | None = None


class PIISpan(BaseModel):
    type: Literal["email", "phone", "url", "aadhaar_like", "pan_like"]
    start: int
    end: int
    length: int


class QualityFlags(BaseModel):
    too_short: bool
    too_long: bool
    mostly_non_alphabetic: bool
    repeated_text: bool
    all_caps: bool
    contains_url: bool
    contains_pii: bool
    possible_injection_phrase: bool
    plain_messages: list[str] = Field(default_factory=list)


class TextReportRequest(BaseModel):
    text: str


class TextReportResponse(BaseModel):
    normalized_text: str
    sentences: list[Sentence]
    language: LanguageResult
    length: LengthReport
    pii_spans: list[PIISpan]
    quality_flags: QualityFlags


class TokenAnalyzeRequest(BaseModel):
    text: str
    tokenizers: list[str] | None = None
    include_ids: bool = True


class TokenItem(BaseModel):
    index: int
    text: str
    raw: str
    id: int | None = None
    start: int
    end: int
    is_special: bool
    is_continuation: bool
    raw_bytes: list[int] | None = None


class TokenizerResult(BaseModel):
    name: str
    model: str
    tokens: list[TokenItem]
    token_count: int
    content_token_count: int
    special_token_count: int
    char_count: int
    chars_per_token: float
    unknown_token_count: int
    truncated: bool
    offsets_reliable: bool = True


class TokenComparison(BaseModel):
    fewest_tokens: str
    highest_chars_per_token: str
    note: str


class TokenAnalyzeResponse(BaseModel):
    results: dict[str, TokenizerResult]
    comparison: TokenComparison


class AttentionAnalyzeRequest(BaseModel):
    text: str
    layer: int | None = None
    head: int | Literal["mean"] | None = None
    max_tokens: int = Field(default=64, ge=4, le=128)
    session_id: str | None = None


class AttentionToken(BaseModel):
    index: int
    text: str
    is_special: bool


class AttentionLink(BaseModel):
    from_idx: int = Field(alias="from", serialization_alias="from")
    to_idx: int = Field(alias="to", serialization_alias="to")
    weight: float


class LayerSummary(BaseModel):
    layer: int
    entropy_mean: float
    special_token_share: float


class NotableLayer(BaseModel):
    kind: Literal["most_focused", "highest_special_share"]
    layer: int
    value: float
    description: str


class AttentionAnalyzeResponse(BaseModel):
    model: str
    session_id: str
    num_layers: int
    num_heads: int
    tokens: list[AttentionToken]
    selected: dict[str, Any]
    matrix: list[list[float]]
    token_importance: list[float]
    top_links: list[dict[str, Any]]
    special_token_share: float
    truncated: bool
    layer_summary: list[LayerSummary]
    notable_layers: list[NotableLayer]
    caveats: list[str]


class EmbeddingInfoRequest(BaseModel):
    text: str
    include_vector: bool = False


class EmbeddingInfoResponse(BaseModel):
    model: str
    dimension: int
    norm: float
    token_count: int
    max_seq_length: int
    truncated: bool
    vector_preview: list[float] | None = None


class SimilarityRequest(BaseModel):
    text_a: str
    text_b: str


class SimilarityResponse(BaseModel):
    model: str
    cosine_similarity: float
