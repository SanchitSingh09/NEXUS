import hashlib
import math
import time
from dataclasses import dataclass
from typing import Any

import torch

from app.config import get_settings
from app.core.errors import AIServiceError
from app.models.loader import load_all_models
from app.models.registry import registry
from app.schemas.analyze import (
    AttentionAnalyzeResponse,
    AttentionToken,
    LayerSummary,
    NotableLayer,
)

ATTENTION_CAVEATS = [
    "Attention weights show where the model routes information, not a complete explanation of why it produced an output.",
    "In BERT-style models a large share of attention often lands on [CLS], [SEP] and punctuation; this is normal and is why the importance view excludes special tokens.",
    "This explorer uses a small encoder for explanation. The embedding model used later for search is a different model.",
]


@dataclass
class CachedAttention:
    created_at: float
    tokens: list[AttentionToken]
    # shape: [num_layers, num_heads, seq, seq]
    attentions: torch.Tensor
    truncated: bool


_ATTN_CACHE: dict[str, CachedAttention] = {}
_CACHE_TTL_SECONDS = 60.0


def _purge_expired_cache() -> None:
    now = time.time()
    expired = [k for k, v in _ATTN_CACHE.items() if now - v.created_at > _CACHE_TTL_SECONDS]
    for k in expired:
        del _ATTN_CACHE[k]


def _compute_layer_summaries(attentions: torch.Tensor, special_mask: list[bool]) -> list[LayerSummary]:
    num_layers = attentions.shape[0]
    special_idx = [i for i, is_sp in enumerate(special_mask) if is_sp]
    summaries: list[LayerSummary] = []

    for layer_idx in range(num_layers):
        # Average over heads -> [seq, seq]
        layer_mean = attentions[layer_idx].mean(dim=0)
        # Shannon entropy per row: -sum(p * log(p + eps))
        eps = 1e-12
        probs = torch.clamp(layer_mean, min=eps)
        row_entropy = -(probs * torch.log(probs)).sum(dim=-1)
        entropy_mean = round(float(row_entropy.mean().item()), 4)

        if special_idx:
            sp_share = float(layer_mean[:, special_idx].sum(dim=-1).mean().item())
        else:
            sp_share = 0.0

        summaries.append(
            LayerSummary(
                layer=layer_idx,
                entropy_mean=entropy_mean,
                special_token_share=round(sp_share, 4),
            )
        )
    return summaries


def analyze_attention(
    text: str,
    layer: int | None = None,
    head: int | str | None = None,
    max_tokens: int = 64,
    session_id: str | None = None,
) -> AttentionAnalyzeResponse:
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

    _purge_expired_cache()
    text_hash = hashlib.sha256(f"{text}|{max_tokens}".encode("utf-8")).hexdigest()[:24]
    cache_key = session_id or text_hash

    cached = _ATTN_CACHE.get(cache_key)
    if cached is None:
        tok = registry.attention_tokenizer
        model = registry.attention_model
        special_ids = set(getattr(tok, "all_special_ids", []) or [])

        full_len = len(tok(text, add_special_tokens=True, truncation=False)["input_ids"])
        encoded = tok(
            text,
            return_tensors="pt",
            truncation=True,
            max_length=max_tokens,
            add_special_tokens=True,
        )
        truncated = full_len > int(encoded["input_ids"].shape[1])

        with torch.inference_mode():
            outputs = model(**encoded, output_attentions=True)

        if not outputs.attentions:
            raise AIServiceError(
                "ATTENTION_EMPTY",
                "Model returned empty attention weights. Ensure attn_implementation='eager'.",
                500,
            )

        # Stack layers -> [num_layers, num_heads, seq, seq] float32 CPU
        stacked = torch.stack([a[0].to(torch.float32) for a in outputs.attentions], dim=0)

        input_ids = encoded["input_ids"][0].tolist()
        raw_tokens = tok.convert_ids_to_tokens(input_ids)
        tokens = [
            AttentionToken(
                index=idx,
                text=t.lstrip("##") if t.startswith("##") and tid not in special_ids else t,
                is_special=(tid in special_ids),
            )
            for idx, (tid, t) in enumerate(zip(input_ids, raw_tokens))
        ]

        cached = CachedAttention(
            created_at=time.time(),
            tokens=tokens,
            attentions=stacked,
            truncated=truncated,
        )
        _ATTN_CACHE[cache_key] = cached

    attentions = cached.attentions
    num_layers, num_heads, seq_len, _ = attentions.shape

    sel_layer = num_layers - 1 if layer is None else layer
    if sel_layer < 0 or sel_layer >= num_layers:
        raise AIServiceError(
            "INVALID_LAYER",
            f"Layer must be between 0 and {num_layers - 1}",
            422,
            {"num_layers": num_layers},
        )

    sel_head: int | str = "mean" if head is None else head
    if sel_head != "mean":
        if not isinstance(sel_head, int) or sel_head < 0 or sel_head >= num_heads:
            raise AIServiceError(
                "INVALID_HEAD",
                f"Head must be 'mean' or an integer between 0 and {num_heads - 1}",
                422,
                {"num_heads": num_heads},
            )
        mat_tensor = attentions[sel_layer, sel_head]
    else:
        mat_tensor = attentions[sel_layer].mean(dim=0)

    matrix = [[round(float(val), 4) for val in row] for row in mat_tensor.tolist()]
    special_mask = [t.is_special for t in cached.tokens]
    special_indices = [i for i, sp in enumerate(special_mask) if sp]

    # Token importance: mean attention RECEIVED (column mean) excluding special tokens, normalised 0-1
    col_means = mat_tensor.mean(dim=0).tolist()
    non_special_scores = [0.0 if special_mask[i] else col_means[i] for i in range(seq_len)]
    max_score = max(non_special_scores) if non_special_scores else 0.0
    if max_score > 0:
        token_importance = [round(s / max_score, 4) for s in non_special_scores]
    else:
        token_importance = [0.0 for _ in range(seq_len)]

    # Top 15 strongest non-special, non-self links
    links: list[dict[str, Any]] = []
    for i in range(seq_len):
        if special_mask[i]:
            continue
        for j in range(seq_len):
            if i == j or special_mask[j]:
                continue
            links.append({"from": i, "to": j, "weight": round(float(mat_tensor[i, j].item()), 4)})
    links.sort(key=lambda x: x["weight"], reverse=True)
    top_links = links[:15]

    special_token_share = (
        round(float(mat_tensor[:, special_indices].sum(dim=-1).mean().item()), 4)
        if special_indices
        else 0.0
    )

    layer_summary = _compute_layer_summaries(attentions, special_mask)
    most_focused = min(layer_summary, key=lambda ls: ls.entropy_mean)
    highest_special = max(layer_summary, key=lambda ls: ls.special_token_share)

    notable_layers = [
        NotableLayer(
            kind="most_focused",
            layer=most_focused.layer,
            value=most_focused.entropy_mean,
            description=(
                f"Layer {most_focused.layer} has the lowest mean attention entropy "
                f"({most_focused.entropy_mean:.3f}), indicating the sharpest token-to-token focus."
            ),
        ),
        NotableLayer(
            kind="highest_special_share",
            layer=highest_special.layer,
            value=highest_special.special_token_share,
            description=(
                f"Layer {highest_special.layer} routes {math.floor(highest_special.special_token_share * 100)}% "
                "of attention mass to special tokens ([CLS]/[SEP]), typical of global pooling layers."
            ),
        ),
    ]

    return AttentionAnalyzeResponse(
        model=registry.attention_model_name,
        session_id=cache_key,
        num_layers=num_layers,
        num_heads=num_heads,
        tokens=cached.tokens,
        selected={"layer": sel_layer, "head": sel_head},
        matrix=matrix,
        token_importance=token_importance,
        top_links=top_links,
        special_token_share=special_token_share,
        truncated=cached.truncated,
        layer_summary=layer_summary,
        notable_layers=notable_layers,
        caveats=ATTENTION_CAVEATS,
    )
