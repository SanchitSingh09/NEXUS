import html
import re
import unicodedata
from typing import Any, Literal

import pysbd
from bs4 import BeautifulSoup
from langdetect import DetectorFactory, LangDetectException, detect_langs

from app.config import get_settings
from app.schemas.analyze import (
    LanguageResult,
    LengthReport,
    NormalizedText,
    PIISpan,
    QualityFlags,
    Sentence,
)

PIIType = Literal["email", "phone", "url", "aadhaar_like", "pan_like"]

DetectorFactory.seed = 0

ZERO_WIDTH_CHARS = {"\u200b", "\u200c", "\u200d", "\ufeff", "\u2060", "\u00ad"}
_TRANSLIT_MARKERS = {
    "mein", "paani", "gaon", "kisan", "samasya", "pind", "layi", "vich",
    "kyunki", "chahiye", "hume", "saade", "parali", "hamare", "garmi",
    "mahine", "sinchai", "bijli", "bachon", "buzurgon", "tareeka",
}

_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?previous\s+instructions", re.IGNORECASE),
    re.compile(r"disregard\s+(all\s+)?(previous|prior)\s+instructions", re.IGNORECASE),
    re.compile(r"\bsystem\s+prompt\b", re.IGNORECASE),
    re.compile(r"\byou\s+are\s+now\b", re.IGNORECASE),
    re.compile(r"reveal\s+(your|the)\s+(secret|system)\s+prompt", re.IGNORECASE),
]

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_URL_RE = re.compile(r"\b(?:https?://|www\.)[^\s<>\"']+", re.IGNORECASE)
_PHONE_RE = re.compile(
    r"(?<!\d)(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)|"
    r"(?<!\d)\+\d{1,3}[\s-]?\(?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}(?!\d)"
)
_AADHAAR_RE = re.compile(r"(?<!\d)\d{4}[\s-]\d{4}[\s-]\d{4}(?!\d)|(?<!\d)\d{12}(?!\d)")
_PAN_RE = re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b")

_SEGMENTER = pysbd.Segmenter(language="en", clean=False)


def normalize_text(text: str) -> NormalizedText:
    original_length = len(text)
    if not text:
        return NormalizedText(
            original_length=0,
            normalized="",
            normalized_length=0,
            offset_map=[],
            had_html=False,
            stripped_control_chars=0,
        )

    had_html = bool(re.search(r"<[a-zA-Z!/][^>]*>", text))
    # Strip HTML tags with BeautifulSoup & decode entities
    working = text
    if had_html:
        soup = BeautifulSoup(working, "html.parser")
        working = soup.get_text(separator=" ")
    working = html.unescape(working)

    # Build character-level mapping from working string back to raw indices (best-effort when HTML stripped)
    # For plain text (no HTML), map each character 1-to-1 before NFKC/whitespace collapse.
    raw_chars: list[tuple[str, int]] = []
    stripped_control = 0

    for idx, ch in enumerate(working):
        orig_idx = idx if not had_html else min(idx, max(original_length - 1, 0))
        if ch in ZERO_WIDTH_CHARS:
            stripped_control += 1
            continue
        cat = unicodedata.category(ch)
        if cat.startswith("C") and ch not in ("\n", "\t", "\r"):
            stripped_control += 1
            continue
        if ch == "\r":
            continue
        if ch == "\t":
            ch = " "
        nfkc = unicodedata.normalize("NFKC", ch)
        for nc in nfkc:
            raw_chars.append((nc, orig_idx))

    # Collapse repeated spaces and >2 consecutive newlines, trim leading/trailing whitespace
    out_chars: list[str] = []
    offset_map: list[int] = []
    newline_run = 0
    space_run = 0

    for ch, orig_idx in raw_chars:
        if ch == "\n":
            # Trim trailing space before newline
            while out_chars and out_chars[-1] == " ":
                out_chars.pop()
                offset_map.pop()
            space_run = 0
            newline_run += 1
            if newline_run <= 2:
                out_chars.append("\n")
                offset_map.append(orig_idx)
        elif ch == " ":
            if not out_chars or out_chars[-1] == "\n":
                continue
            space_run += 1
            if space_run == 1:
                out_chars.append(" ")
                offset_map.append(orig_idx)
        else:
            newline_run = 0
            space_run = 0
            out_chars.append(ch)
            offset_map.append(orig_idx)

    while out_chars and out_chars[-1] in (" ", "\n"):
        out_chars.pop()
        offset_map.pop()

    normalized = "".join(out_chars)
    return NormalizedText(
        original_length=original_length,
        normalized=normalized,
        normalized_length=len(normalized),
        offset_map=offset_map,
        had_html=had_html,
        stripped_control_chars=stripped_control,
    )


def split_sentences(text: str) -> list[Sentence]:
    if not text or not text.strip():
        return []
    raw_sents = _SEGMENTER.segment(text)
    sentences: list[Sentence] = []
    cursor = 0
    for idx, sent in enumerate(raw_sents):
        cleaned = sent.strip()
        if not cleaned:
            continue
        pos = text.find(cleaned, cursor)
        if pos == -1:
            pos = cursor
        end = pos + len(cleaned)
        sentences.append(Sentence(index=len(sentences), text=cleaned, start=pos, end=end))
        cursor = end
    return sentences


def detect_language(text: str) -> LanguageResult:
    stripped = text.strip()
    if len(stripped) < 20:
        if not stripped:
            return LanguageResult(code="unknown", confidence=0.0, is_reliable=False)
        try:
            langs = detect_langs(stripped)
            top = langs[0]
            return LanguageResult(
                code=top.lang,
                confidence=round(float(top.prob), 4),
                is_reliable=False,
            )
        except LangDetectException:
            return LanguageResult(code="unknown", confidence=0.0, is_reliable=False)

    # Check for Latin-script transliterated Hindi/Punjabi markers
    words = set(re.findall(r"[a-zA-Z]+", stripped.lower()))
    translit_hits = len(words.intersection(_TRANSLIT_MARKERS))
    is_translit = translit_hits >= 2

    try:
        langs = detect_langs(stripped)
        top = langs[0]
        conf = round(float(top.prob), 4)
        reliable = conf >= 0.75 and not is_translit
        return LanguageResult(
            code="hi-Latn" if is_translit and top.lang != "hi" else top.lang,
            confidence=conf,
            is_reliable=reliable,
            is_transliterated_or_mixed=is_translit,
        )
    except LangDetectException:
        return LanguageResult(
            code="unknown",
            confidence=0.0,
            is_reliable=False,
            is_transliterated_or_mixed=is_translit,
        )


def check_length(text: str, tokenizer: Any, max_tokens: int) -> LengthReport:
    words = len(text.split()) if text.strip() else 0
    if not text:
        return LengthReport(
            chars=0,
            words=0,
            tokens=0,
            max_tokens=max_tokens,
            will_truncate=False,
            truncated_at_char=None,
        )

    encoded = tokenizer(
        text,
        add_special_tokens=True,
        return_offsets_mapping=True,
        truncation=False,
    )
    input_ids = encoded["input_ids"]
    offsets = encoded.get("offset_mapping", [])
    token_count = len(input_ids)
    will_truncate = token_count > max_tokens

    truncated_at_char: int | None = None
    if will_truncate and offsets and len(offsets) >= max_tokens:
        # Find last non-zero end offset within max_tokens - 1 (leaving room for [SEP])
        for start, end in reversed(offsets[: max(max_tokens - 1, 1)]):
            if end > 0:
                truncated_at_char = end
                break

    return LengthReport(
        chars=len(text),
        words=words,
        tokens=token_count,
        max_tokens=max_tokens,
        will_truncate=will_truncate,
        truncated_at_char=truncated_at_char,
    )


def detect_pii(text: str) -> list[PIISpan]:
    if not text:
        return []
    spans: list[PIISpan] = []
    occupied: list[tuple[int, int]] = []

    def add_span(ptype: PIIType, start: int, end: int) -> None:
        for os, oe in occupied:
            if not (end <= os or start >= oe):
                return
        occupied.append((start, end))
        spans.append(PIISpan(type=ptype, start=start, end=end, length=end - start))

    for m in _EMAIL_RE.finditer(text):
        add_span("email", m.start(), m.end())
    for m in _URL_RE.finditer(text):
        add_span("url", m.start(), m.end())
    for m in _PAN_RE.finditer(text):
        add_span("pan_like", m.start(), m.end())
    for m in _AADHAAR_RE.finditer(text):
        add_span("aadhaar_like", m.start(), m.end())
    for m in _PHONE_RE.finditer(text):
        add_span("phone", m.start(), m.end())

    spans.sort(key=lambda s: s.start)
    return spans


def basic_quality_flags(text: str) -> QualityFlags:
    settings = get_settings()
    stripped = text.strip()
    words = stripped.split() if stripped else []
    word_count = len(words)

    too_short = word_count < 15
    too_long = len(text) > settings.MAX_INPUT_CHARS

    alpha_chars = sum(1 for c in stripped if c.isalpha())
    non_space_chars = sum(1 for c in stripped if not c.isspace())
    mostly_non_alphabetic = non_space_chars > 0 and (alpha_chars / non_space_chars) < 0.45

    # Repeated text check: single char repeated >= 12 times or duplicate sentences
    repeated_char = bool(re.search(r"(.)\1{11,}", stripped))
    lower_words = [w.lower() for w in words]
    repeated_words = len(lower_words) >= 12 and (len(set(lower_words)) / len(lower_words)) < 0.25
    repeated_text = repeated_char or repeated_words

    letters = [c for c in stripped if c.isalpha()]
    all_caps = len(letters) >= 15 and sum(1 for c in letters if c.isupper()) / len(letters) > 0.85

    pii = detect_pii(text)
    contains_url = any(p.type == "url" for p in pii)
    contains_pii = any(p.type != "url" for p in pii)
    possible_injection = any(pat.search(text) for pat in _INJECTION_PATTERNS)

    messages: list[str] = []
    if too_short:
        messages.append("Very short — add more detail so we can find better matches.")
    if too_long:
        messages.append(f"Text exceeds {settings.MAX_INPUT_CHARS} characters and may be truncated.")
    if mostly_non_alphabetic:
        messages.append("Mostly numbers or symbols — include descriptive text for matching.")
    if repeated_text:
        messages.append("Detected repetitive characters or phrases.")
    if all_caps:
        messages.append("Text is mostly uppercase; normal casing improves readability.")
    if contains_pii:
        messages.append(
            "We noticed what looks like a phone number, email, or ID. Consider removing it — it will be visible to reviewers."
        )
    if possible_injection:
        messages.append("Contains instruction-like phrasing; treated strictly as plain challenge text.")

    return QualityFlags(
        too_short=too_short,
        too_long=too_long,
        mostly_non_alphabetic=mostly_non_alphabetic,
        repeated_text=repeated_text,
        all_caps=all_caps,
        contains_url=contains_url,
        contains_pii=contains_pii,
        possible_injection_phrase=possible_injection,
        plain_messages=messages,
    )
