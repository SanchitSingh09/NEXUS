"""Phase 11 Language & Script Detection, Indic Normalisation, Transliteration, and Token Fertility."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Any

from app.models.registry import registry

_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
_GURMUKHI_DIGITS = str.maketrans("੦੧੨੩੪੫੬੭੮੯", "0123456789")
_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")

_HI_LATN_MARKERS = {
    "mein", "paani", "pani", "gaon", "kisan", "samasya", "kyunki", "chahiye",
    "hume", "hamare", "garmi", "mahine", "sinchai", "bijli", "bachon", "buzurgon",
    "tareeka", "hai", "nahi", "kaise", "kahan", "bahut", "liye", "saath", "karna",
    "jal", "swasthya", "shiksha", "sadak", "kheti", "fasal", "madad",
}
_PA_LATN_MARKERS = {
    "pind", "layi", "vich", "saade", "parali", "tuhade", "sade", "kiven",
    "kithe", "bahut", "nal", "chahida", "hai", "nahi", "paani", "kheti",
    "dooja", "wala", "hor", "kujh", "sanu", "tusi", "assi",
}

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?।॥])\s+")


def detect_scripts(text: str) -> dict[str, Any]:
    counts: dict[str, int] = {
        "Deva": 0,
        "Guru": 0,
        "Arab": 0,
        "Beng": 0,
        "Taml": 0,
        "Telu": 0,
        "Gujr": 0,
        "Knda": 0,
        "Mlym": 0,
        "Orya": 0,
        "Latn": 0,
        "Other": 0,
    }
    for ch in text:
        if ch.isspace() or ch.isdigit() or unicodedata.category(ch).startswith("P"):
            continue
        cp = ord(ch)
        if 0x0900 <= cp <= 0x097F:
            counts["Deva"] += 1
        elif 0x0A00 <= cp <= 0x0A7F:
            counts["Guru"] += 1
        elif 0x0600 <= cp <= 0x06FF:
            counts["Arab"] += 1
        elif 0x0980 <= cp <= 0x09FF:
            counts["Beng"] += 1
        elif 0x0B80 <= cp <= 0x0BFF:
            counts["Taml"] += 1
        elif 0x0C00 <= cp <= 0x0C7F:
            counts["Telu"] += 1
        elif 0x0A80 <= cp <= 0x0AFF:
            counts["Gujr"] += 1
        elif 0x0C80 <= cp <= 0x0CFF:
            counts["Knda"] += 1
        elif 0x0D00 <= cp <= 0x0D7F:
            counts["Mlym"] += 1
        elif 0x0B00 <= cp <= 0x0B7F:
            counts["Orya"] += 1
        elif (0x0041 <= cp <= 0x007A) or (0x00C0 <= cp <= 0x024F):
            counts["Latn"] += 1
        else:
            counts["Other"] += 1
    total = max(1, sum(counts.values()))
    dist = {k: round(v / total, 4) for k, v in counts.items() if v > 0}
    non_zero = [k for k, v in counts.items() if v > 0 and k != "Other"]
    indic_count = sum(v for k, v in counts.items() if k not in ("Latn", "Other"))
    if len(non_zero) > 1:
        kind = "mixed-script"
    elif counts["Latn"] > 0 and indic_count > 0:
        kind = "latin-with-indic"
    else:
        kind = "single-script"
    return {"distribution": dist, "counts": counts, "classification": kind}


def split_indic_sentences(text: str) -> list[dict[str, Any]]:
    """Split text at ., !, ?, danda (।), and double danda (॥) with character offsets."""
    spans: list[dict[str, Any]] = []
    start = 0
    for m in _SENTENCE_SPLIT_RE.finditer(text):
        end = m.start()
        chunk = text[start:end].strip()
        if chunk:
            spans.append({"text": chunk, "start": start, "end": end})
        start = m.end()
    tail = text[start:].strip()
    if tail:
        spans.append({"text": tail, "start": start, "end": len(text)})
    return spans


def _detect_single_span(span_text: str) -> tuple[str, str, float, bool]:
    sc = detect_scripts(span_text)["counts"]
    deva, guru, arab, latn = sc["Deva"], sc["Guru"], sc["Arab"], sc["Latn"]
    total = max(1, deva + guru + arab + latn)

    if guru >= max(deva, arab, latn) and guru > 0:
        return "pa", "Guru", round(guru / total, 4), False
    if deva >= max(guru, arab, latn) and deva > 0:
        return "hi", "Deva", round(deva / total, 4), False
    if arab >= max(deva, guru, latn) and arab > 0:
        return "ur", "Arab", round(arab / total, 4), False

    words = [w.strip(".,!?;:\"'()").lower() for w in span_text.split() if w.strip()]
    pa_hits = sum(1 for w in words if w in _PA_LATN_MARKERS)
    hi_hits = sum(1 for w in words if w in _HI_LATN_MARKERS)
    if pa_hits > hi_hits and pa_hits >= 1:
        conf = min(0.95, 0.55 + 0.1 * pa_hits)
        return "pa-Latn", "Latn", round(conf, 4), True
    if hi_hits >= 1:
        conf = min(0.95, 0.55 + 0.1 * hi_hits)
        return "hi-Latn", "Latn", round(conf, 4), True

    return "en", "Latn", round(min(0.98, 0.6 + 0.03 * len(words)), 4), False


def detect_language_full(text: str) -> dict[str, Any]:
    """Full Phase 11 detection: primary language, script, per-sentence spans, code-mixing, romanisation."""
    stripped = text.strip()
    if not stripped:
        return {
            "primary": "en",
            "script": "Latn",
            "confidence": 0.0,
            "reliable": False,
            "is_code_mixed": False,
            "is_romanised": False,
            "scripts": detect_scripts(""),
            "spans": [],
        }

    script_info = detect_scripts(stripped)
    raw_spans = split_indic_sentences(stripped) or [{"text": stripped, "start": 0, "end": len(stripped)}]
    spans_out: list[dict[str, Any]] = []
    lang_counts: dict[str, int] = {}

    for sp in raw_spans:
        lang, script, conf, is_rom = _detect_single_span(sp["text"])
        spans_out.append(
            {
                "text": sp["text"],
                "start": sp["start"],
                "end": sp["end"],
                "lang": lang,
                "script": script,
                "confidence": conf,
                "is_romanised": is_rom,
            }
        )
        lang_counts[lang] = lang_counts.get(lang, 0) + len(sp["text"])

    primary = max(lang_counts, key=lambda k: lang_counts[k])
    primary_span = next((s for s in spans_out if s["lang"] == primary), spans_out[0])
    is_code_mixed = len(lang_counts) > 1 or script_info["classification"] == "mixed-script"
    is_romanised = any(s["is_romanised"] for s in spans_out)
    reliable = len(stripped) >= 12 and float(primary_span["confidence"]) >= 0.55

    return {
        "primary": primary,
        "script": primary_span["script"],
        "confidence": primary_span["confidence"],
        "reliable": reliable,
        "is_code_mixed": is_code_mixed,
        "is_romanised": is_romanised,
        "scripts": script_info,
        "spans": spans_out,
    }


@dataclass
class IndicNormalizedResult:
    original: str
    normalized: str
    offset_map: list[int]


def normalize_indic_text(text: str) -> IndicNormalizedResult:
    """Idempotent Unicode NFC + Indic digit normalisation + stray ZWJ removal with offset map."""
    nfc = unicodedata.normalize("NFC", text)
    out_chars: list[str] = []
    offset_map: list[int] = []
    prev_space = False

    for idx, ch in enumerate(nfc):
        # Convert Indic digits to ASCII
        mapped = ch.translate(_DEVANAGARI_DIGITS).translate(_GURMUKHI_DIGITS).translate(_ARABIC_DIGITS)
        if mapped in ("\u200b", "\ufeff", "\u00ad"):
            continue
        if mapped.isspace():
            if prev_space:
                continue
            out_chars.append(" ")
            offset_map.append(min(idx, max(0, len(text) - 1)))
            prev_space = True
        else:
            out_chars.append(mapped)
            offset_map.append(min(idx, max(0, len(text) - 1)))
            prev_space = False

    normalized = "".join(out_chars).strip()
    return IndicNormalizedResult(original=text, normalized=normalized, offset_map=offset_map[: len(normalized)])


_ROMAN_TO_DEVA = [
    ("sh", "श"), ("ch", "च"), ("th", "थ"), ("dh", "ध"), ("kh", "ख"), ("gh", "घ"), ("bh", "भ"), ("ph", "फ"),
    ("aa", "आ"), ("ee", "ई"), ("oo", "ऊ"), ("ai", "ऐ"), ("au", "औ"),
    ("a", "अ"), ("i", "इ"), ("u", "उ"), ("e", "ए"), ("o", "ओ"),
    ("k", "क"), ("g", "ग"), ("j", "ज"), ("t", "त"), ("d", "द"), ("n", "न"),
    ("p", "प"), ("b", "ब"), ("m", "म"), ("y", "य"), ("r", "र"), ("l", "ल"),
    ("v", "व"), ("w", "व"), ("s", "स"), ("h", "ह"),
]
_ROMAN_TO_GURU = [
    ("sh", "ਸ਼"), ("ch", "ਚ"), ("th", "ਥ"), ("dh", "ਧ"), ("kh", "ਖ"), ("gh", "ਘ"), ("bh", "ਭ"), ("ph", "ਫ"),
    ("aa", "ਆ"), ("ee", "ਈ"), ("oo", "ਊ"), ("ai", "ਐ"), ("au", "ਔ"),
    ("a", "ਅ"), ("i", "ਇ"), ("u", "ਉ"), ("e", "ਏ"), ("o", "ਓ"),
    ("k", "ਕ"), ("g", "ਗ"), ("j", "ਜ"), ("t", "ਤ"), ("d", "ਦ"), ("n", "ਨ"),
    ("p", "ਪ"), ("b", "ਬ"), ("m", "ਮ"), ("y", "ਯ"), ("r", "ਰ"), ("l", "ਲ"),
    ("v", "ਵ"), ("w", "ਵ"), ("s", "ਸ"), ("h", "ਹ"),
]
_DEVA_TO_ROMAN = {v: k for k, v in _ROMAN_TO_DEVA}
_GURU_TO_ROMAN = {v: k for k, v in _ROMAN_TO_GURU}


def transliterate_text(text: str, from_script: str, to_script: str) -> dict[str, Any]:
    """Rule-based suggested transliteration across Latn, Deva, and Guru."""
    if from_script == to_script:
        return {"text": text, "from_script": from_script, "to_script": to_script, "suggested": False}

    out = text
    if from_script == "Latn" and to_script in ("Deva", "Guru"):
        table = _ROMAN_TO_DEVA if to_script == "Deva" else _ROMAN_TO_GURU
        res: list[str] = []
        i = 0
        lower = text.lower()
        while i < len(lower):
            matched = False
            for src, dst in table:
                if lower.startswith(src, i):
                    res.append(dst)
                    i += len(src)
                    matched = True
                    break
            if not matched:
                res.append(text[i])
                i += 1
        out = "".join(res)
    elif from_script in ("Deva", "Guru") and to_script == "Latn":
        rev = _DEVA_TO_ROMAN if from_script == "Deva" else _GURU_TO_ROMAN
        out = "".join(rev.get(ch, ch) for ch in text)

    return {"text": out, "from_script": from_script, "to_script": to_script, "suggested": True}


def compute_token_fertility(text: str) -> dict[str, Any]:
    """Compute tokens-per-word and tokens-per-char across available tokenizer families."""
    words = max(1, len(text.split()))
    chars = max(1, len(text))
    results: dict[str, dict[str, float | int]] = {}

    if registry.tokenizers:
        for family, (_name, tok) in registry.tokenizers.items():
            ids = tok.encode(text, add_special_tokens=False)
            n_tok = len(ids)
            results[family] = {
                "token_count": n_tok,
                "tokens_per_word": round(n_tok / words, 3),
                "tokens_per_char": round(n_tok / chars, 3),
            }
    else:
        # Deterministic byte/subword proxy when models are not loaded
        utf8_len = len(text.encode("utf-8"))
        for family, factor in (("wordpiece", 1.15), ("bpe", 1.35), ("sentencepiece", 1.05)):
            n_tok = max(1, int(round((utf8_len / 3.2) * factor)))
            results[family] = {
                "token_count": n_tok,
                "tokens_per_word": round(n_tok / words, 3),
                "tokens_per_char": round(n_tok / chars, 3),
            }

    return {"word_count": words, "char_count": chars, "tokenizers": results}
