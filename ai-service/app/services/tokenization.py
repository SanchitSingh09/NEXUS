import hashlib
from collections import OrderedDict
from typing import Any

from app.config import get_settings
from app.core.errors import AIServiceError
from app.models.loader import load_all_models
from app.models.registry import registry
from app.schemas.analyze import (
    TokenAnalyzeResponse,
    TokenComparison,
    TokenItem,
    TokenizerResult,
)

# 500-entry LRU cache keyed by (sha256, tokenizer_name, model_name)
_TOKEN_LRU: OrderedDict[tuple[str, str, str], TokenizerResult] = OrderedDict()
_LRU_MAX = 500


def _decode_bpe_display(raw_tok: str, tokenizer: Any) -> tuple[str, list[int] | None]:
    byte_decoder = getattr(tokenizer, "byte_decoder", None)
    if not byte_decoder:
        cleaned = raw_tok.replace("Ġ", " ")
        return cleaned, None
    try:
        raw_bytes = [byte_decoder[ch] for ch in raw_tok if ch in byte_decoder]
        decoded = bytes(raw_bytes).decode("utf-8", errors="replace")
        return decoded, raw_bytes
    except Exception:
        return raw_tok.replace("Ġ", " "), None


def _tokenize_single(name: str, model_name: str, tokenizer: Any, text: str, include_ids: bool) -> TokenizerResult:
    text_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
    cache_key = (text_hash, name, model_name)

    if include_ids and cache_key in _TOKEN_LRU:
        _TOKEN_LRU.move_to_end(cache_key)
        return _TOKEN_LRU[cache_key]

    unk_id = getattr(tokenizer, "unk_token_id", None)
    special_ids = set(getattr(tokenizer, "all_special_ids", []) or [])
    if unk_id is not None:
        special_ids.discard(unk_id)
    max_len = getattr(tokenizer, "model_max_length", 512)
    if max_len > 100_000:
        max_len = 512

    offsets_reliable = True
    try:
        encoded = tokenizer(
            text,
            add_special_tokens=True,
            return_offsets_mapping=True,
            truncation=True,
            max_length=max_len,
        )
        offsets = encoded.get("offset_mapping", [])
    except Exception:
        offsets_reliable = False
        encoded = tokenizer(
            text,
            add_special_tokens=True,
            truncation=True,
            max_length=max_len,
        )
        offsets = [(0, 0)] * len(encoded["input_ids"])

    input_ids: list[int] = encoded["input_ids"]
    raw_tokens: list[str] = tokenizer.convert_ids_to_tokens(input_ids)

    # Check truncation against full length
    full_ids = tokenizer(text, add_special_tokens=True, truncation=False)["input_ids"]
    truncated = len(full_ids) > len(input_ids)

    items: list[TokenItem] = []
    content_count = 0
    special_count = 0
    unk_count = 0

    for idx, (tok_id, raw_tok) in enumerate(zip(input_ids, raw_tokens)):
        is_special = tok_id in special_ids
        if is_special:
            special_count += 1
        else:
            content_count += 1
        if unk_id is not None and tok_id == unk_id:
            unk_count += 1

        start, end = offsets[idx] if idx < len(offsets) else (0, 0)

        is_continuation = False
        display_text = raw_tok
        raw_bytes: list[int] | None = None

        if not is_special:
            if name == "wordpiece":
                if raw_tok.startswith("##"):
                    is_continuation = True
                    display_text = raw_tok[2:]
            elif name == "bpe":
                decoded, raw_bytes = _decode_bpe_display(raw_tok, tokenizer)
                display_text = decoded
                # In GPT-2 BPE, tokens without leading space mid-word are continuations if start > 0 and text[start-1] != space
                if start > 0 and start < len(text) and not text[start - 1].isspace() and not decoded.startswith(" "):
                    is_continuation = True
            elif name == "sentencepiece":
                if raw_tok.startswith("\u2581"):
                    display_text = " " + raw_tok[1:] if idx > 1 else raw_tok[1:]
                else:
                    is_continuation = start > 0 and not text[start - 1].isspace()

        items.append(
            TokenItem(
                index=idx,
                text=display_text,
                raw=raw_tok,
                id=tok_id if include_ids else None,
                start=int(start),
                end=int(end),
                is_special=is_special,
                is_continuation=is_continuation,
                raw_bytes=raw_bytes,
            )
        )

    char_count = len(text)
    chars_per_token = round(char_count / max(content_count, 1), 3)

    result = TokenizerResult(
        name=name,
        model=model_name,
        tokens=items,
        token_count=len(items),
        content_token_count=content_count,
        special_token_count=special_count,
        char_count=char_count,
        chars_per_token=chars_per_token,
        unknown_token_count=unk_count,
        truncated=truncated,
        offsets_reliable=offsets_reliable,
    )

    if include_ids:
        _TOKEN_LRU[cache_key] = result
        if len(_TOKEN_LRU) > _LRU_MAX:
            _TOKEN_LRU.popitem(last=False)

    return result


def analyze_tokens(
    text: str,
    requested_tokenizers: list[str] | None = None,
    include_ids: bool = True,
) -> TokenAnalyzeResponse:
    settings = get_settings()
    if not text or not text.strip():
        raise AIServiceError("EMPTY_INPUT", "Input text cannot be empty", 422)
    if len(text) > settings.MAX_INPUT_CHARS:
        raise AIServiceError(
            "INPUT_TOO_LONG",
            f"Input exceeds maximum of {settings.MAX_INPUT_CHARS} characters",
            422,
            {"max_chars": settings.MAX_INPUT_CHARS, "actual_chars": len(text)},
        )

    if not registry.loaded:
        load_all_models()

    names = requested_tokenizers or list(registry.tokenizers.keys())
    unknown = [n for n in names if n not in registry.tokenizers]
    if unknown:
        raise AIServiceError(
            "UNKNOWN_TOKENIZER",
            f"Unknown tokenizer(s): {', '.join(unknown)}",
            422,
            {"available": list(registry.tokenizers.keys())},
        )

    results: dict[str, TokenizerResult] = {}
    for name in names:
        model_name, tok = registry.tokenizers[name]
        results[name] = _tokenize_single(name, model_name, tok, text, include_ids)

    # Comparison block
    by_tokens = sorted(results.values(), key=lambda r: r.content_token_count)
    by_cpt = sorted(results.values(), key=lambda r: r.chars_per_token, reverse=True)
    fewest = by_tokens[0]
    most = by_tokens[-1]

    if len(by_tokens) >= 2 and most.content_token_count > 0:
        pct = round(
            (most.content_token_count - fewest.content_token_count)
            / most.content_token_count
            * 100
        )
        note = (
            f"{fewest.name} used {pct}% fewer content tokens than {most.name} "
            f"({fewest.content_token_count} vs {most.content_token_count}) on this text."
        )
    else:
        note = f"{fewest.name} produced {fewest.content_token_count} content tokens."

    return TokenAnalyzeResponse(
        results=results,
        comparison=TokenComparison(
            fewest_tokens=fewest.name,
            highest_chars_per_token=by_cpt[0].name,
            note=note,
        ),
    )
