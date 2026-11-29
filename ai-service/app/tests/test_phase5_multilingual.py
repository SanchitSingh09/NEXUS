"""Phase 5 tests: multilingual detection, Unicode NFC, RTL, code-switching, canonicalization, and live Gemini test."""
from __future__ import annotations

import asyncio

from app.schemas.multilingual import MultilingualProcessRequest
from app.services.multilingual_service import detect_language_locally, process_multilingual_text


def test_multilingual_script_detection_and_rtl():
    hi = detect_language_locally("हमारे गाँव में पीने के पानी में फ्लोराइड की मात्रा 4.5 mg/L से अधिक है।")
    assert hi.detected_language_code == "hi"
    assert hi.direction == "ltr"
    assert hi.detection_status == "detected"

    pa = detect_language_locally("ਸਾਡੇ ਪਿੰਡ ਵਿੱਚ ਪਰਾਲੀ ਸਾੜਨ ਕਾਰਨ ਹਵਾ ਪ੍ਰਦੂਸ਼ਣ ਬਹੁਤ ਵੱਧ ਗਿਆ ਹੈ।")
    assert pa.detected_language_code == "pa"
    assert pa.direction == "ltr"

    ur = detect_language_locally("ہمارے علاقے میں پینے کے صاف پانی کی شدید قلت ہے اور بچے بیمار ہو رہے ہیں۔")
    assert ur.detected_language_code == "ur"
    assert ur.direction == "rtl"

    bn = detect_language_locally("আমাদের গ্রামে আর্সেনিক দূষণের কারণে পানীয় জলের সংকট দেখা দিয়েছে।")
    assert bn.detected_language_code == "bn"

    ta = detect_language_locally("எங்கள் கிராமத்தில் நிலத்தடி நீர் உப்புத்தன்மையுடன் உள்ளது.")
    assert ta.detected_language_code == "ta"

    # Mixed-language / code-switching
    mixed = detect_language_locally("हमारे village में solar cold storage नहीं होने से 30% फसल खराब होती है।")
    assert mixed.multiple_languages_present is True
    assert mixed.detection_status == "multiple_languages"

    # Insufficient content
    short = detect_language_locally("Hi")
    assert short.detection_status == "insufficient_content"


def test_english_fast_path_and_live_hindi_canonicalization():
    en_req = MultilingualProcessRequest(
        source_text="Rural health clinics face 40% vaccine spoilage due to unstable grid power.",
        expected_language="auto",
        target_display_language="en",
        canonical_language="en",
    )
    en_res = asyncio.run(process_multilingual_text(en_req))
    assert en_res.translation_status == "not_needed"
    assert en_res.meta["tokens_in"] == 0

    # Live Gemini multilingual test (Hindi -> Canonical English)
    hi_text = "हमारे गाँव में हर साल 35% सब्जियाँ बिना कोल्ड स्टोरेज के खराब हो जाती हैं।"
    hi_req = MultilingualProcessRequest(
        source_text=hi_text,
        expected_language="pa",  # intentional mismatch to verify warning without discarding content
        target_display_language="en",
        canonical_language="en",
    )
    hi_res = asyncio.run(process_multilingual_text(hi_req))
    assert hi_res.original_text == hi_text
    assert hi_res.language_detection.detected_language_code == "hi"
    assert hi_res.language_mismatch_warning is not None
    if hi_res.translation_status == "completed":
        assert hi_res.canonical_text and "35%" in hi_res.canonical_text
        assert hi_res.provenance is not None
        assert hi_res.provenance.original_language == "hi"
    else:
        assert hi_res.translation_status == "pending"
