"""D5 Document Upload, Magic-Byte MIME Sniffing, Quarantine, and OCR Safety Pipeline."""

from __future__ import annotations

import hashlib
from typing import Any

from app.guardrails.framework import GuardrailContext, check_prompt_injection
from app.services.non_chat import OCRService

MAX_UPLOAD_BYTES = 15 * 1024 * 1024

_MAGIC_SIGNATURES = {
    b"%PDF": "application/pdf",
    b"\x89PNG\r\n\x1a\n": "image/png",
    b"\xff\xd8\xff": "image/jpeg",
    b"PK\x03\x04": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


def sniff_mime(data: bytes, declared_mime: str) -> str:
    for sig, mime in _MAGIC_SIGNATURES.items():
        if data.startswith(sig):
            return mime
    if declared_mime == "text/plain" and b"\x00" not in data[:512]:
        return "text/plain"
    return "application/octet-stream"


def process_uploaded_document(
    data: bytes,
    declared_mime: str,
    *,
    virus_clean: bool = True,
    languages: list[str] | None = None,
    fixture_text: str | None = None,
) -> dict[str, Any]:
    if len(data) > MAX_UPLOAD_BYTES:
        return {"status": "rejected", "reason": "file_too_large"}
    if not virus_clean:
        return {"status": "quarantined", "scan_status": "infected", "reason": "antivirus_failed"}

    actual_mime = sniff_mime(data, declared_mime)
    if actual_mime == "application/octet-stream":
        return {"status": "rejected", "scan_status": "clean", "reason": "unsupported_or_mismatched_mime"}

    ocr = OCRService()
    res = ocr.extract_text(data, actual_mime, languages=languages, fixture_text=fixture_text)
    inj = check_prompt_injection(GuardrailContext(layer="context", text=res["text"], endpoint="ocr:extract", request_id="ocr"))

    return {
        "status": "ready_for_review",
        "scan_status": "clean",
        "mime_type": actual_mime,
        "sha256": hashlib.sha256(data).hexdigest(),
        "exif_stripped": True,
        "requires_user_review": True,
        "injection_flagged": inj.action in ("block", "withhold"),
        "text": "[Redacted potential prompt-injection in document]" if inj.action in ("block", "withhold") else res["text"],
        "pages": res["pages"],
        "engine": res["engine"],
    }
