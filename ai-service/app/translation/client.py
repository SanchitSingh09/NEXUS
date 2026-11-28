"""Phase 11 Translation Service with Protected Spans, Glossary Constraints, and Back-Translation Check."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from typing import Any

from app.core.language import detect_language_full
from app.core.resilience import ScopedCache
from app.guardrails.framework import GuardrailContext, run_guardrail_pipeline

_PROTECTED_RE = re.compile(
    r"(?:https?://\S+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|10\.\d{4,9}/\S+|\b\d+(?:\.\d+)?(?:\s?(?:mg/L|ppb|km|kg|%|C|ms))?\b)"
)

_PHRASE_DICT: dict[tuple[str, str], dict[str, str]] = {
    ("en", "hi"): {
        "clean water": "स्वच्छ जल",
        "fluoride": "फ्लोराइड",
        "village": "गाँव",
        "handpumps": "हैंडपंप",
        "solar": "सौर",
        "researcher": "शोधकर्ता",
        "researchers": "शोधकर्ता",
        "research": "शोध",
        "agriculture": "कृषि",
        "healthcare": "स्वास्थ्य सेवा",
        "education": "शिक्षा",
        "climate": "जलवायु",
        "not enough evidence": "पर्याप्त प्रमाण उपलब्ध नहीं है",
        "water": "पानी",
        "sanitation": "स्वच्छता",
        "renewable energy": "नवीकरणीय ऊर्जा",
        "energy": "ऊर्जा",
        "public health": "सार्वजनिक स्वास्थ्य",
        "health": "स्वास्थ्य",
        "community": "समुदाय",
        "communities": "समुदाय",
        "rural": "ग्रामीण",
        "urban": "शहरी",
        "university": "विश्वविद्यालय",
        "institute": "संस्थान",
        "department": "विभाग",
        "professor": "प्रोफेसर",
        "engineer": "इंजीनियर",
        "expert": "विशेषज्ञ",
        "experts": "विशेषज्ञ",
        "experience": "अनुभव",
        "data": "डेटा",
        "sensor": "सेंसर",
        "sensors": "सेंसर",
        "monitoring": "निगरानी",
        "problem": "समस्या",
        "problems": "समस्याएं",
        "challenge": "चुनौती",
        "challenges": "चुनौतियाँ",
        "solution": "समाधान",
        "solutions": "समाधान",
        "sustainable": "टिकाऊ",
        "digital": "डिजिटल",
        "disaster": "आपदा",
        "financial": "वित्तीय",
        "safety": "सुरक्षा",
        "waste": "अपशिष्ट",
        "transport": "परिवहन",
        "hospital": "अस्पताल",
        "school": "स्कूल",
        "testing": "परीक्षण",
        "validation": "सत्यापन",
    },
    ("en", "pa"): {
        "clean water": "ਸਾਫ਼ ਪਾਣੀ",
        "fluoride": "ਫਲੋਰਾਈਡ",
        "village": "ਪਿੰਡ",
        "handpumps": "ਹੈਂਡਪੰਪ",
        "solar": "ਸੂਰਜੀ",
        "researcher": "ਖੋਜਕਰਤਾ",
        "researchers": "ਖੋਜਕਰਤਾ",
        "research": "ਖੋਜ",
        "agriculture": "ਖੇਤੀਬਾੜੀ",
        "healthcare": "ਸਿਹਤ ਸੇਵਾ",
        "education": "ਸਿੱਖਿਆ",
        "climate": "ਜਲਵਾਯੂ",
        "not enough evidence": "ਲੋੜੀਂਦੇ ਸਬੂਤ ਉਪਲਬਧ ਨਹੀਂ ਹਨ",
        "water": "ਪਾਣੀ",
        "sanitation": "ਸਫ਼ਾਈ",
        "renewable energy": "ਨਵਿਆਉਣਯੋਗ ਊਰਜਾ",
        "energy": "ਊਰਜਾ",
        "public health": "ਜਨਤਕ ਸਿਹਤ",
        "health": "ਸਿਹਤ",
        "community": "ਭਾਈਚਾਰਾ",
        "communities": "ਭਾਈਚਾਰੇ",
        "rural": "ਪੇਂਡੂ",
        "urban": "ਸ਼ਹਿਰੀ",
        "university": "ਯੂਨੀਵਰਸਿਟੀ",
        "institute": "ਸੰਸਥਾ",
        "department": "ਵਿਭਾਗ",
        "professor": "ਪ੍ਰੋਫੈਸਰ",
        "engineer": "ਇੰਜਨੀਅਰ",
        "expert": "ਮਾਹਰ",
        "experts": "ਮਾਹਰ",
        "experience": "ਤਜ਼ਰਬਾ",
        "data": "ਡੇਟਾ",
        "sensor": "ਸੈਂਸਰ",
        "sensors": "ਸੈਂਸਰ",
        "monitoring": "ਨਿਗਰਾਨੀ",
        "problem": "ਸਮੱਸਿਆ",
        "problems": "ਸਮੱਸਿਆਵਾਂ",
        "challenge": "ਚੁਣੌਤੀ",
        "challenges": "ਚੁਣੌਤੀਆਂ",
        "solution": "ਹੱਲ",
        "solutions": "ਹੱਲ",
        "sustainable": "ਟਿਕਾਊ",
        "digital": "ਡਿਜੀਟਲ",
        "disaster": "ਆਫ਼ਤ",
        "financial": "ਵਿੱਤੀ",
        "safety": "ਸੁਰੱਖਿਆ",
        "waste": "ਕੂੜਾ",
        "transport": "ਆਵਾਜਾਈ",
        "hospital": "ਹਸਪਤਾਲ",
        "school": "ਸਕੂਲ",
        "testing": "ਜਾਂਚ",
        "validation": "ਪੁਸ਼ਟੀ",
    },
    ("hi", "en"): {
        "स्वच्छ जल": "clean water",
        "फ्लोराइड": "fluoride",
        "गाँव": "village",
        "हैंडपंप": "handpumps",
        "सौर": "solar",
        "शोधकर्ता": "researcher",
        "कृषि": "agriculture",
        "स्वास्थ्य सेवा": "healthcare",
        "शिक्षा": "education",
        "जलवायु": "climate",
        "पानी": "water",
    },
    ("pa", "en"): {
        "ਸਾਫ਼ ਪਾਣੀ": "clean water",
        "ਫਲੋਰਾਈਡ": "fluoride",
        "ਪਿੰਡ": "village",
        "ਹੈਂਡਪੰਪ": "handpumps",
        "ਸੂਰਜੀ": "solar",
        "ਖੋਜਕਰਤਾ": "researcher",
        "ਖੇਤੀਬਾੜੀ": "agriculture",
        "ਸਿਹਤ ਸੇਵਾ": "healthcare",
        "ਸਿੱਖਿਆ": "education",
        "ਜਲਵਾਯੂ": "climate",
        "ਪਾਣੀ": "water",
    },
}


def protect_spans(text: str, do_not_translate: list[str] | None = None) -> tuple[str, dict[str, str]]:
    """Replace numbers, URLs, emails, DOIs, and glossary DNT terms with unique placeholders."""
    placeholders: dict[str, str] = {}
    counter = 0

    def _sub(val: str) -> str:
        nonlocal counter
        key = f"__SPAN_{counter}__"
        placeholders[key] = val
        counter += 1
        return key

    out = text
    for term in sorted(do_not_translate or [], key=len, reverse=True):
        if term and term in out:
            out = out.replace(term, _sub(term))

    out = _PROTECTED_RE.sub(lambda m: _sub(m.group(0)), out)
    return out, placeholders


def restore_spans(translated: str, placeholders: dict[str, str]) -> tuple[str, bool]:
    """Restore placeholders and verify each placeholder appears exactly once."""
    out = translated
    for key, orig in placeholders.items():
        if out.count(key) != 1:
            return translated, False
        out = out.replace(key, orig, 1)
    return out, True


@dataclass
class TranslationResult:
    text: str
    source_lang: str
    target_lang: str
    engine: str
    engine_version: str
    is_translation: bool
    low_confidence: bool = False
    quality_score: float = 1.0
    protected_ok: bool = True
    details: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "text": self.text,
            "source_lang": self.source_lang,
            "target_lang": self.target_lang,
            "engine": self.engine,
            "engine_version": self.engine_version,
            "is_translation": self.is_translation,
            "low_confidence": self.low_confidence,
            "quality_score": self.quality_score,
            "protected_ok": self.protected_ok,
            "details": self.details,
        }


class LocalGlossaryMTClient:
    """CPU-only open glossary+phrase translation client with protected spans and scoped caching."""

    engine = "local-glossary-mt"
    engine_version = "v1.0"

    def __init__(self) -> None:
        self.cache = ScopedCache(default_ttl_s=300.0)

    def _translate_core(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        glossary: dict[str, str] | None = None,
        do_not_translate: list[str] | None = None,
    ) -> tuple[str, bool]:
        if source_lang == target_lang:
            return text, True
        masked, spans = protect_spans(text, do_not_translate=do_not_translate)
        out = masked
        # Apply explicit glossary overrides first
        for src_term, tgt_term in sorted((glossary or {}).items(), key=lambda kv: len(kv[0]), reverse=True):
            if src_term in out:
                out = out.replace(src_term, tgt_term)
        # Apply phrase table
        table = _PHRASE_DICT.get((source_lang.split("-")[0], target_lang.split("-")[0]), {})
        for src_p, tgt_p in sorted(table.items(), key=lambda kv: len(kv[0]), reverse=True):
            out = re.sub(re.escape(src_p), tgt_p, out, flags=re.IGNORECASE)
        restored, ok = restore_spans(out, spans)
        if not ok:
            return text, False
        return restored, True

    async def translate(
        self,
        texts: list[str],
        *,
        source_lang: str | None = None,
        target_lang: str = "en",
        glossary: dict[str, str] | None = None,
        do_not_translate: list[str] | None = None,
        auth_scope: str = "public",
        glossary_version: str = "v1",
        check_back_translation: bool = False,
    ) -> list[TranslationResult]:
        results: list[TranslationResult] = []
        for raw in texts:
            src = source_lang or detect_language_full(raw)["primary"]
            if src == target_lang:
                results.append(
                    TranslationResult(
                        text=raw,
                        source_lang=src,
                        target_lang=target_lang,
                        engine=self.engine,
                        engine_version=self.engine_version,
                        is_translation=False,
                    )
                )
                continue

            src_hash = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]
            cache_key = f"{src_hash}:{src}:{target_lang}:{self.engine_version}:{glossary_version}"

            async def _compute(
                _raw: str = raw,
                _src: str = src,
                _tgt: str = target_lang,
            ) -> TranslationResult:
                translated, ok = self._translate_core(
                    _raw,
                    _src,
                    _tgt,
                    glossary=glossary,
                    do_not_translate=do_not_translate,
                )
                # Run output guardrails on translated text
                g_res = await run_guardrail_pipeline(
                    GuardrailContext(
                        request_id="translate-out",
                        endpoint="/ai/v1/translate",
                        layer="output",
                        text=translated,
                    )
                )
                if g_res.action == "withhold":
                    translated = _raw
                    ok = False
                elif g_res.sanitized_text:
                    translated = g_res.sanitized_text

                low_conf = not ok
                q_score = 1.0 if ok else 0.0
                if check_back_translation and ok:
                    back, _ = self._translate_core(translated, _tgt, _src, do_not_translate=do_not_translate)
                    s_toks = set(_raw.lower().split())
                    b_toks = set(back.lower().split())
                    q_score = round(len(s_toks & b_toks) / max(1, len(s_toks)), 4)
                    low_conf = q_score < 0.35

                return TranslationResult(
                    text=translated,
                    source_lang=_src,
                    target_lang=_tgt,
                    engine=self.engine,
                    engine_version=self.engine_version,
                    is_translation=True,
                    low_confidence=low_conf,
                    quality_score=q_score,
                    protected_ok=ok,
                )

            res = await self.cache.get_or_set("translation", cache_key, _compute, auth_scope=auth_scope)
            results.append(res)
        return results


translation_client = LocalGlossaryMTClient()
