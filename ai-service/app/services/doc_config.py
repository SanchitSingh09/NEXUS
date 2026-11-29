"""Centralized configuration limits for Phase 3 document processing."""
from __future__ import annotations

import os


DOC_EXTRACTION_VERSION = "3.0.0"


def get_doc_limits() -> dict[str, int]:
    return {
        "max_documents": max(1, int(os.getenv("SUBMISSION_MAX_DOCUMENTS", "5"))),
        "max_file_bytes": max(1024 * 1024, int(os.getenv("SUBMISSION_MAX_FILE_BYTES", str(15 * 1024 * 1024)))),
        "max_total_bytes": max(1024 * 1024, int(os.getenv("SUBMISSION_MAX_TOTAL_DOC_BYTES", str(50 * 1024 * 1024)))),
        "max_total_pages": max(1, int(os.getenv("SUBMISSION_MAX_TOTAL_PAGES", "60"))),
        "max_extracted_chars": max(2000, int(os.getenv("SUBMISSION_MAX_EXTRACTED_CHARS", "120000"))),
        "max_xlsx_rows_per_sheet": max(10, int(os.getenv("SUBMISSION_MAX_XLSX_ROWS_PER_SHEET", "200"))),
        "max_xlsx_cells": max(100, int(os.getenv("SUBMISSION_MAX_XLSX_CELLS", "5000"))),
        "max_archive_uncompressed_bytes": max(
            1024 * 1024, int(os.getenv("SUBMISSION_MAX_ARCHIVE_UNCOMPRESSED_BYTES", str(100 * 1024 * 1024)))
        ),
        "max_scanned_pages_vision": max(1, int(os.getenv("SUBMISSION_MAX_SCANNED_PAGES_VISION", "8"))),
    }
