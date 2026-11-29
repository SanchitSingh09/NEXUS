"""Secure local document validation and structured extraction (PDF, DOCX, PPTX, XLSX, TXT, MD)."""
from __future__ import annotations

import io
import os
import zipfile
from dataclasses import dataclass, field
from typing import Any

import defusedxml.ElementTree as DefusedET
import docx
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table as DocxTable
from docx.text.paragraph import Paragraph as DocxParagraph
import fitz  # PyMuPDF
import openpyxl
from pptx import Presentation

from app.schemas.documents import ExtractedSection, ExtractedTable, ProcessedDocumentResult
from app.services.doc_config import get_doc_limits


@dataclass
class ScannedPageRender:
    asset_id: str
    filename: str
    page_number: int
    png_bytes: bytes


@dataclass
class LocalExtractionOutput:
    doc_result: ProcessedDocumentResult
    scanned_renders: list[ScannedPageRender] = field(default_factory=list)


def detect_document_type(raw_bytes: bytes, filename: str, declared_mime: str) -> str:
    """Detect actual document type from file magic bytes and internal structure, never trusting filename/MIME alone."""
    if not raw_bytes:
        return "unknown"
    if raw_bytes.startswith(b"%PDF-"):
        return "pdf"
    if raw_bytes.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                names = set(zf.namelist())
                if any(n.startswith("word/") for n in names):
                    return "docx"
                if any(n.startswith("ppt/") for n in names):
                    return "pptx"
                if any(n.startswith("xl/") for n in names):
                    return "xlsx"
        except zipfile.BadZipFile:
            return "corrupted_zip"
        return "unknown"
    # Plain text / Markdown check: reject binary NUL bytes in sample
    sample = raw_bytes[:4096]
    if b"\x00" in sample:
        return "unknown"
    ext = os.path.splitext(filename.lower())[1]
    if ext == ".md" or declared_mime in ("text/markdown", "text/x-markdown"):
        return "md"
    if ext == ".txt" or declared_mime.startswith("text/"):
        return "txt"
    return "unknown"


def _inspect_office_zip_security(raw_bytes: bytes, limits: dict[str, int]) -> tuple[bool, list[str], str | None]:
    """Check Office ZIP container for path traversal, ZIP bombs, macros, and external XML links."""
    warnings: list[str] = []
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            total_uncompressed = 0
            for info in zf.infolist():
                norm_name = info.filename.replace("\\", "/")
                if norm_name.startswith("/") or ".." in norm_name.split("/"):
                    return False, warnings, f"Unsafe archive path detected: {info.filename}"
                total_uncompressed += max(0, info.file_size)
                if total_uncompressed > limits["max_archive_uncompressed_bytes"]:
                    return False, warnings, "Archive uncompressed size exceeds security limit (ZIP bomb protection)."
                if info.compress_size > 0 and (info.file_size / info.compress_size) > 120 and info.file_size > 5 * 1024 * 1024:
                    return False, warnings, "Suspicious archive compression ratio detected."

                lower = norm_name.lower()
                if "vbaproject.bin" in lower or lower.endswith(".bin") and "vba" in lower:
                    warnings.append("Embedded macro binary detected and ignored (macros are never executed).")

                if lower.endswith(".rels") and info.file_size < 1_000_000:
                    try:
                        xml_bytes = zf.read(info.filename)
                        root = DefusedET.fromstring(xml_bytes)
                        for elem in root.iter():
                            if elem.attrib.get("TargetMode") == "External":
                                warnings.append("External relationship link detected and blocked from fetching.")
                                break
                    except Exception:
                        return False, warnings, f"Malformed XML relationship part: {info.filename}"
        return True, list(dict.fromkeys(warnings)), None
    except zipfile.BadZipFile:
        return False, warnings, "Corrupted or malformed Office ZIP container."


def _extract_pdf(asset_id: str, filename: str, sha256: str, raw_bytes: bytes, limits: dict[str, int]) -> LocalExtractionOutput:
    warnings: list[str] = []
    sections: list[ExtractedSection] = []
    tables: list[ExtractedTable] = []
    scanned_pages: list[int] = []
    scanned_renders: list[ScannedPageRender] = []
    embedded_images = 0

    try:
        doc = fitz.open(stream=raw_bytes, filetype="pdf")
    except Exception as exc:
        return LocalExtractionOutput(
            doc_result=ProcessedDocumentResult(
                asset_id=asset_id,
                filename=filename,
                file_type="pdf",
                sha256=sha256,
                status="corrupted",
                error_code="CORRUPTED_PDF",
                error_message=f"PDF file could not be opened: {exc}",
            )
        )

    try:
        if doc.needs_pass:
            return LocalExtractionOutput(
                doc_result=ProcessedDocumentResult(
                    asset_id=asset_id,
                    filename=filename,
                    file_type="pdf",
                    sha256=sha256,
                    status="encrypted",
                    page_or_slide_count=len(doc),
                    error_code="ENCRYPTED_PDF",
                    error_message="PDF is password-protected or encrypted. Please upload an unlocked copy.",
                )
            )

        page_count = len(doc)
        if page_count == 0:
            return LocalExtractionOutput(
                doc_result=ProcessedDocumentResult(
                    asset_id=asset_id,
                    filename=filename,
                    file_type="pdf",
                    sha256=sha256,
                    status="failed",
                    error_code="EMPTY_DOCUMENT",
                    error_message="PDF contains zero pages.",
                )
            )

        if page_count > limits["max_total_pages"]:
            warnings.append(
                f"PDF has {page_count} pages; processing capped at {limits['max_total_pages']} pages."
            )

        process_limit = min(page_count, limits["max_total_pages"])
        total_chars = 0

        for idx in range(process_limit):
            page_num = idx + 1
            page = doc[idx]
            page_images = page.get_images(full=False)
            embedded_images += len(page_images)
            drawings_count = len(page.get_drawings())

            raw_text = (page.get_text("text") or "").strip()
            clean_chars = len("".join(raw_text.split()))

            # Extract tables via PyMuPDF find_tables if available
            page_tables_count = 0
            try:
                tf = page.find_tables()
                for t_idx, tab in enumerate(tf.tables):
                    extracted = tab.extract() or []
                    if not extracted:
                        continue
                    headers = [str(c or "").strip() for c in extracted[0]]
                    rows = [[str(c or "").strip() for c in r] for r in extracted[1:]]
                    if any(headers) or rows:
                        page_tables_count += 1
                        tables.append(
                            ExtractedTable(
                                table_id=f"{asset_id}-p{page_num}-t{t_idx + 1}",
                                asset_id=asset_id,
                                filename=filename,
                                source_ref=f"Page {page_num}, Table {t_idx + 1}",
                                headers=headers,
                                rows=rows[:50],
                                row_count=len(rows),
                                truncated=len(rows) > 50,
                            )
                        )
            except Exception:
                warnings.append(f"Table detection skipped on page {page_num}.")

            is_scanned = clean_chars < 40 and (len(page_images) > 0 or drawings_count > 10)
            if is_scanned:
                scanned_pages.append(page_num)
                if len(scanned_renders) < limits["max_scanned_pages_vision"]:
                    pix = page.get_pixmap(dpi=150, alpha=False)
                    scanned_renders.append(
                        ScannedPageRender(
                            asset_id=asset_id,
                            filename=filename,
                            page_number=page_num,
                            png_bytes=pix.tobytes("png"),
                        )
                    )
                else:
                    warnings.append(
                        f"Scanned page {page_num} exceeded per-run vision quota ({limits['max_scanned_pages_vision']} pages)."
                    )
                sections.append(
                    ExtractedSection(
                        section_id=f"{asset_id}-p{page_num}",
                        asset_id=asset_id,
                        filename=filename,
                        location_label=f"Page {page_num}",
                        page_or_slide=page_num,
                        heading=f"Page {page_num} (Scanned / Visual)",
                        text=raw_text,
                        extraction_method="gemini_vision_ocr",
                        confidence="medium",
                        is_scanned=True,
                        warnings=["Scanned or image-heavy page queued for visual recognition."] if not raw_text else [],
                    )
                )
            else:
                if clean_chars == 0 and len(page_images) == 0:
                    sections.append(
                        ExtractedSection(
                            section_id=f"{asset_id}-p{page_num}",
                            asset_id=asset_id,
                            filename=filename,
                            location_label=f"Page {page_num}",
                            page_or_slide=page_num,
                            heading=f"Page {page_num}",
                            text="",
                            extraction_method="pymupdf_text",
                            confidence="low",
                            is_scanned=False,
                            warnings=["No extractable text or visual content found on this page."],
                        )
                    )
                else:
                    remaining = max(0, limits["max_extracted_chars"] - total_chars)
                    clipped = raw_text[:remaining]
                    total_chars += len(clipped)
                    sections.append(
                        ExtractedSection(
                            section_id=f"{asset_id}-p{page_num}",
                            asset_id=asset_id,
                            filename=filename,
                            location_label=f"Page {page_num}",
                            page_or_slide=page_num,
                            heading=f"Page {page_num}",
                            text=clipped,
                            extraction_method="pymupdf_text",
                            confidence="high",
                            is_scanned=False,
                            warnings=(
                                [f"Page {page_num} also contains {len(page_images)} embedded figure(s)."]
                                if len(page_images) > 0
                                else []
                            ),
                        )
                    )

        status = "partial" if warnings and not sections else "success"
        return LocalExtractionOutput(
            doc_result=ProcessedDocumentResult(
                asset_id=asset_id,
                filename=filename,
                file_type="pdf",
                sha256=sha256,
                status=status,
                page_or_slide_count=page_count,
                scanned_pages=scanned_pages,
                tables_count=len(tables),
                embedded_images_count=embedded_images,
                warnings=warnings,
                sections=sections,
                tables=tables,
            ),
            scanned_renders=scanned_renders,
        )
    finally:
        doc.close()


def _extract_docx(asset_id: str, filename: str, sha256: str, raw_bytes: bytes, limits: dict[str, int]) -> LocalExtractionOutput:
    ok, sec_warnings, sec_err = _inspect_office_zip_security(raw_bytes, limits)
    if not ok:
        return LocalExtractionOutput(
            doc_result=ProcessedDocumentResult(
                asset_id=asset_id,
                filename=filename,
                file_type="docx",
                sha256=sha256,
                status="corrupted",
                warnings=sec_warnings,
                error_code="MALFORMED_OFFICE_CONTAINER",
                error_message=sec_err or "Malformed DOCX archive.",
            )
        )

    try:
        document = docx.Document(io.BytesIO(raw_bytes))
    except Exception as exc:
        return LocalExtractionOutput(
            doc_result=ProcessedDocumentResult(
                asset_id=asset_id,
                filename=filename,
                file_type="docx",
                sha256=sha256,
                status="corrupted",
                warnings=sec_warnings,
                error_code="CORRUPTED_DOCX",
                error_message=f"DOCX could not be parsed: {exc}",
            )
        )

    sections: list[ExtractedSection] = []
    tables: list[ExtractedTable] = []
    warnings = list(sec_warnings)

    current_heading = "Document Body"
    buffer_lines: list[str] = []
    section_idx = 0
    table_idx = 0
    total_chars = 0

    def flush_section():
        nonlocal section_idx, total_chars
        text = "\n".join(buffer_lines).strip()
        buffer_lines.clear()
        if not text:
            return
        section_idx += 1
        remaining = max(0, limits["max_extracted_chars"] - total_chars)
        clipped = text[:remaining]
        total_chars += len(clipped)
        sections.append(
            ExtractedSection(
                section_id=f"{asset_id}-s{section_idx}",
                asset_id=asset_id,
                filename=filename,
                location_label=f"Section: {current_heading}",
                heading=current_heading,
                text=clipped,
                extraction_method="python_docx",
                confidence="high",
            )
        )

    for child in document.element.body.iterchildren():
        if isinstance(child, CT_P):
            para = DocxParagraph(child, document)
            txt = (para.text or "").strip()
            if not txt:
                continue
            style_name = (para.style.name if para.style else "") or ""
            if style_name.lower().startswith("heading"):
                flush_section()
                current_heading = txt[:140]
            elif "list" in style_name.lower():
                buffer_lines.append(f"- {txt}")
            else:
                buffer_lines.append(txt)
        elif isinstance(child, CT_Tbl):
            tbl = DocxTable(child, document)
            table_idx += 1
            raw_rows: list[list[str]] = []
            for row in tbl.rows:
                raw_rows.append([cell.text.strip().replace("\n", " ") for cell in row.cells])
            if raw_rows:
                headers = raw_rows[0]
                data_rows = raw_rows[1:]
                tables.append(
                    ExtractedTable(
                        table_id=f"{asset_id}-t{table_idx}",
                        asset_id=asset_id,
                        filename=filename,
                        source_ref=f"Section '{current_heading}', Table {table_idx}",
                        headers=headers,
                        rows=data_rows[:50],
                        row_count=len(data_rows),
                        truncated=len(data_rows) > 50,
                    )
                )
                buffer_lines.append(f"[Table {table_idx}: {', '.join(h for h in headers if h)}]")

    flush_section()

    # Extract unique headers/footers if non-empty
    hf_texts: list[str] = []
    for sec in document.sections:
        for p in sec.header.paragraphs:
            if p.text.strip():
                hf_texts.append(f"Header: {p.text.strip()}")
        for p in sec.footer.paragraphs:
            if p.text.strip():
                hf_texts.append(f"Footer: {p.text.strip()}")
    unique_hf = list(dict.fromkeys(hf_texts))
    if unique_hf:
        sections.append(
            ExtractedSection(
                section_id=f"{asset_id}-hf",
                asset_id=asset_id,
                filename=filename,
                location_label="Headers & Footers",
                heading="Document Headers & Footers",
                text="\n".join(unique_hf),
                extraction_method="python_docx",
                confidence="medium",
            )
        )

    embedded_images = len(document.inline_shapes)
    if embedded_images > 0:
        warnings.append(f"Document contains {embedded_images} embedded image(s).")

    return LocalExtractionOutput(
        doc_result=ProcessedDocumentResult(
            asset_id=asset_id,
            filename=filename,
            file_type="docx",
            sha256=sha256,
            status="success" if sections or tables else "partial",
            page_or_slide_count=max(1, len(sections)),
            tables_count=len(tables),
            embedded_images_count=embedded_images,
            warnings=warnings,
            sections=sections,
            tables=tables,
        )
    )


def _extract_pptx(asset_id: str, filename: str, sha256: str, raw_bytes: bytes, limits: dict[str, int]) -> LocalExtractionOutput:
    ok, sec_warnings, sec_err = _inspect_office_zip_security(raw_bytes, limits)
    if not ok:
        return LocalExtractionOutput(
            doc_result=ProcessedDocumentResult(
                asset_id=asset_id,
                filename=filename,
                file_type="pptx",
                sha256=sha256,
                status="corrupted",
                warnings=sec_warnings,
                error_code="MALFORMED_OFFICE_CONTAINER",
                error_message=sec_err or "Malformed PPTX archive.",
            )
        )

    try:
        prs = Presentation(io.BytesIO(raw_bytes))
    except Exception as exc:
        return LocalExtractionOutput(
            doc_result=ProcessedDocumentResult(
                asset_id=asset_id,
                filename=filename,
                file_type="pptx",
                sha256=sha256,
                status="corrupted",
                warnings=sec_warnings,
                error_code="CORRUPTED_PPTX",
                error_message=f"PPTX could not be parsed: {exc}",
            )
        )

    sections: list[ExtractedSection] = []
    tables: list[ExtractedTable] = []
    warnings = list(sec_warnings)
    embedded_images = 0
    total_chars = 0
    slide_count = len(prs.slides)

    if slide_count > limits["max_total_pages"]:
        warnings.append(f"Presentation has {slide_count} slides; capped at {limits['max_total_pages']}.")

    for idx, slide in enumerate(list(prs.slides)[: limits["max_total_pages"]]):
        slide_num = idx + 1
        title_text = ""
        if slide.shapes.title and slide.shapes.title.has_text_frame:
            title_text = slide.shapes.title.text_frame.text.strip()

        lines: list[str] = []
        slide_images = 0
        for shape in slide.shapes:
            if shape.shape_type == 13:  # PICTURE
                slide_images += 1
                embedded_images += 1
            if shape.has_text_frame:
                if slide.shapes.title and shape == slide.shapes.title:
                    continue
                for para in shape.text_frame.paragraphs:
                    txt = para.text.strip()
                    if txt:
                        indent = "  " * int(para.level or 0)
                        lines.append(f"{indent}- {txt}")
            if shape.has_table:
                tbl = shape.table
                raw_rows = [
                    [cell.text.strip().replace("\n", " ") for cell in row.cells]
                    for row in tbl.rows
                ]
                if raw_rows:
                    t_num = len(tables) + 1
                    tables.append(
                        ExtractedTable(
                            table_id=f"{asset_id}-sl{slide_num}-t{t_num}",
                            asset_id=asset_id,
                            filename=filename,
                            source_ref=f"Slide {slide_num}, Table {t_num}",
                            headers=raw_rows[0],
                            rows=raw_rows[1:51],
                            row_count=max(0, len(raw_rows) - 1),
                            truncated=len(raw_rows) > 51,
                        )
                    )
                    lines.append(f"[Table on Slide {slide_num}]")

        notes_text = ""
        try:
            if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                notes_text = slide.notes_slide.notes_text_frame.text.strip()
        except Exception:
            pass
        if notes_text:
            lines.append(f"Speaker Notes: {notes_text}")

        body_text = "\n".join(lines).strip()
        remaining = max(0, limits["max_extracted_chars"] - total_chars)
        clipped = body_text[:remaining]
        total_chars += len(clipped)

        slide_warnings = [f"Slide {slide_num} contains {slide_images} embedded image(s)."] if slide_images > 0 else []
        sections.append(
            ExtractedSection(
                section_id=f"{asset_id}-sl{slide_num}",
                asset_id=asset_id,
                filename=filename,
                location_label=f"Slide {slide_num}",
                page_or_slide=slide_num,
                heading=title_text or f"Slide {slide_num}",
                text=clipped,
                extraction_method="python_pptx",
                confidence="high" if (title_text or clipped) else "low",
                warnings=slide_warnings,
            )
        )

    return LocalExtractionOutput(
        doc_result=ProcessedDocumentResult(
            asset_id=asset_id,
            filename=filename,
            file_type="pptx",
            sha256=sha256,
            status="success" if sections else "partial",
            page_or_slide_count=slide_count,
            tables_count=len(tables),
            embedded_images_count=embedded_images,
            warnings=warnings,
            sections=sections,
            tables=tables,
        )
    )


def _extract_xlsx(asset_id: str, filename: str, sha256: str, raw_bytes: bytes, limits: dict[str, int]) -> LocalExtractionOutput:
    ok, sec_warnings, sec_err = _inspect_office_zip_security(raw_bytes, limits)
    if not ok:
        return LocalExtractionOutput(
            doc_result=ProcessedDocumentResult(
                asset_id=asset_id,
                filename=filename,
                file_type="xlsx",
                sha256=sha256,
                status="corrupted",
                warnings=sec_warnings,
                error_code="MALFORMED_OFFICE_CONTAINER",
                error_message=sec_err or "Malformed XLSX archive.",
            )
        )

    try:
        wb_values = openpyxl.load_workbook(io.BytesIO(raw_bytes), read_only=True, data_only=True)
        wb_formulas = openpyxl.load_workbook(io.BytesIO(raw_bytes), read_only=True, data_only=False)
    except Exception as exc:
        return LocalExtractionOutput(
            doc_result=ProcessedDocumentResult(
                asset_id=asset_id,
                filename=filename,
                file_type="xlsx",
                sha256=sha256,
                status="corrupted",
                warnings=sec_warnings,
                error_code="CORRUPTED_XLSX",
                error_message=f"XLSX could not be parsed: {exc}",
            )
        )

    sections: list[ExtractedSection] = []
    tables: list[ExtractedTable] = []
    warnings = list(sec_warnings)
    total_cells = 0
    max_rows_per_sheet = limits["max_xlsx_rows_per_sheet"]
    max_cells = limits["max_xlsx_cells"]

    try:
        sheet_names = wb_values.sheetnames
        for s_idx, sheet_name in enumerate(sheet_names):
            ws_val = wb_values[sheet_name]
            ws_frm = wb_formulas[sheet_name]
            is_hidden = getattr(ws_val, "sheet_state", "visible") != "visible"
            sheet_warnings: list[str] = []
            if is_hidden:
                sheet_warnings.append(f"Worksheet '{sheet_name}' is hidden in the workbook.")

            extracted_rows: list[list[str]] = []
            uncached_formulas = 0
            truncated = False

            for r_idx, (val_row, frm_row) in enumerate(
                zip(ws_val.iter_rows(values_only=True), ws_frm.iter_rows(values_only=True))
            ):
                if r_idx >= max_rows_per_sheet or total_cells >= max_cells:
                    truncated = True
                    break
                row_vals: list[str] = []
                non_empty = False
                for val_cell, frm_cell in zip(val_row, frm_row):
                    total_cells += 1
                    if isinstance(frm_cell, str) and frm_cell.startswith("="):
                        if val_cell is None:
                            uncached_formulas += 1
                            row_vals.append(f"[Formula: {frm_cell} (cached result unavailable)]")
                        else:
                            row_vals.append(f"{val_cell} [={frm_cell[1:]}]")
                        non_empty = True
                    elif val_cell is not None:
                        row_vals.append(str(val_cell).strip())
                        if str(val_cell).strip():
                            non_empty = True
                    else:
                        row_vals.append("")
                if non_empty:
                    # Trim trailing empty cells
                    while row_vals and row_vals[-1] == "":
                        row_vals.pop()
                    extracted_rows.append(row_vals)

            if uncached_formulas > 0:
                sheet_warnings.append(
                    f"{uncached_formulas} formula cell(s) have no cached calculated value in the workbook."
                )
            if truncated:
                sheet_warnings.append(
                    f"Worksheet '{sheet_name}' truncated to respect row/cell limits ({max_rows_per_sheet} rows / {max_cells} cells)."
                )

            if extracted_rows:
                headers = extracted_rows[0]
                data_rows = extracted_rows[1:]
                col_count = max(len(headers), max((len(r) for r in data_rows), default=0))
                end_col = openpyxl.utils.get_column_letter(max(1, col_count))
                cell_range = f"A1:{end_col}{len(extracted_rows)}"
                tables.append(
                    ExtractedTable(
                        table_id=f"{asset_id}-sh{s_idx + 1}",
                        asset_id=asset_id,
                        filename=filename,
                        source_ref=f"Sheet '{sheet_name}' ({cell_range})",
                        headers=headers,
                        rows=data_rows[:100],
                        row_count=len(data_rows),
                        truncated=truncated or len(data_rows) > 100,
                        note="Hidden sheet" if is_hidden else None,
                    )
                )
                summary_lines = [
                    f"Worksheet: {sheet_name} ({cell_range}, {len(data_rows)} data rows)",
                    f"Columns: {', '.join(h for h in headers if h) or 'Unnamed'}",
                ]
                for sample_r in data_rows[:8]:
                    summary_lines.append(" | ".join(sample_r))
                sections.append(
                    ExtractedSection(
                        section_id=f"{asset_id}-sh{s_idx + 1}",
                        asset_id=asset_id,
                        filename=filename,
                        location_label=f"Sheet '{sheet_name}' ({cell_range})",
                        heading=f"Worksheet: {sheet_name}",
                        text="\n".join(summary_lines),
                        extraction_method="openpyxl_xlsx",
                        confidence="high",
                        warnings=sheet_warnings,
                    )
                )
            else:
                warnings.extend(sheet_warnings)
    finally:
        wb_values.close()
        wb_formulas.close()

    return LocalExtractionOutput(
        doc_result=ProcessedDocumentResult(
            asset_id=asset_id,
            filename=filename,
            file_type="xlsx",
            sha256=sha256,
            status="success" if tables else "partial",
            page_or_slide_count=len(sheet_names),
            tables_count=len(tables),
            warnings=warnings,
            sections=sections,
            tables=tables,
        )
    )


def _extract_plain_text(
    asset_id: str, filename: str, file_type: str, sha256: str, raw_bytes: bytes, limits: dict[str, int]
) -> LocalExtractionOutput:
    try:
        text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        text = raw_bytes.decode("latin-1", errors="replace")

    text = text.strip()
    if not text:
        return LocalExtractionOutput(
            doc_result=ProcessedDocumentResult(
                asset_id=asset_id,
                filename=filename,
                file_type=file_type,  # type: ignore[arg-type]
                sha256=sha256,
                status="failed",
                error_code="EMPTY_DOCUMENT",
                error_message="Text document is empty.",
            )
        )

    clipped = text[: limits["max_extracted_chars"]]
    sections: list[ExtractedSection] = []
    if file_type == "md":
        current_heading = "Introduction"
        buf: list[str] = []
        idx = 0
        for line in clipped.splitlines():
            if line.lstrip().startswith("#"):
                if buf:
                    idx += 1
                    sections.append(
                        ExtractedSection(
                            section_id=f"{asset_id}-s{idx}",
                            asset_id=asset_id,
                            filename=filename,
                            location_label=f"Section: {current_heading}",
                            heading=current_heading,
                            text="\n".join(buf).strip(),
                            extraction_method="plain_text",
                            confidence="high",
                        )
                    )
                    buf.clear()
                current_heading = line.lstrip("#").strip() or "Section"
            else:
                buf.append(line)
        if buf:
            idx += 1
            sections.append(
                ExtractedSection(
                    section_id=f"{asset_id}-s{idx}",
                    asset_id=asset_id,
                    filename=filename,
                    location_label=f"Section: {current_heading}",
                    heading=current_heading,
                    text="\n".join(buf).strip(),
                    extraction_method="plain_text",
                    confidence="high",
                )
            )
    else:
        sections.append(
            ExtractedSection(
                section_id=f"{asset_id}-s1",
                asset_id=asset_id,
                filename=filename,
                location_label="Full Text",
                heading=filename,
                text=clipped,
                extraction_method="plain_text",
                confidence="high",
            )
        )

    return LocalExtractionOutput(
        doc_result=ProcessedDocumentResult(
            asset_id=asset_id,
            filename=filename,
            file_type=file_type,  # type: ignore[arg-type]
            sha256=sha256,
            status="success",
            page_or_slide_count=1,
            sections=sections,
        )
    )


def extract_document_locally(
    asset_id: str,
    filename: str,
    declared_mime: str,
    sha256: str,
    raw_bytes: bytes,
) -> LocalExtractionOutput:
    """Validate and extract a single uploaded document locally before any AI call."""
    limits = get_doc_limits()
    if len(raw_bytes) > limits["max_file_bytes"]:
        return LocalExtractionOutput(
            doc_result=ProcessedDocumentResult(
                asset_id=asset_id,
                filename=filename,
                file_type="unknown",
                sha256=sha256,
                status="too_large",
                error_code="FILE_TOO_LARGE",
                error_message="Document exceeds maximum allowed file size.",
            )
        )

    detected = detect_document_type(raw_bytes, filename, declared_mime)
    if detected == "pdf":
        return _extract_pdf(asset_id, filename, sha256, raw_bytes, limits)
    if detected == "docx":
        return _extract_docx(asset_id, filename, sha256, raw_bytes, limits)
    if detected == "pptx":
        return _extract_pptx(asset_id, filename, sha256, raw_bytes, limits)
    if detected == "xlsx":
        return _extract_xlsx(asset_id, filename, sha256, raw_bytes, limits)
    if detected in ("txt", "md"):
        return _extract_plain_text(asset_id, filename, detected, sha256, raw_bytes, limits)

    return LocalExtractionOutput(
        doc_result=ProcessedDocumentResult(
            asset_id=asset_id,
            filename=filename,
            file_type="unknown",
            sha256=sha256,
            status="corrupted" if detected == "corrupted_zip" else "unsupported",
            error_code="UNSUPPORTED_OR_CORRUPTED",
            error_message="Document format is unsupported or its contents do not match a valid PDF, DOCX, PPTX, XLSX, TXT, or MD file.",
        )
    )
