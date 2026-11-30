"""Pydantic schemas for Phase 3 Advanced PDF & Document Intelligence."""
from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


ExtractionMethodType = Literal[
    "pymupdf_text",
    "gemini_vision_ocr",
    "mixed_pdf",
    "python_docx",
    "python_pptx",
    "openpyxl_xlsx",
    "plain_text",
    "none",
]

DocumentStatusType = Literal[
    "success",
    "partial",
    "failed",
    "encrypted",
    "corrupted",
    "unsupported",
    "too_large",
]


class DocumentInputItem(BaseModel):
    asset_id: str
    filename: str
    mime_type: str
    file_base64: str
    sha256: str = ""


class DocumentProcessRequest(BaseModel):
    submission_id: str
    documents: list[DocumentInputItem] = Field(min_length=1, max_length=10)
    force_reprocess: bool = False
    allow_unrelated_combine: bool = False


class ExtractedTable(BaseModel):
    table_id: str
    asset_id: str
    filename: str
    source_ref: str
    headers: list[str] = Field(default_factory=list)
    rows: list[list[str]] = Field(default_factory=list)
    row_count: int = 0
    truncated: bool = False
    note: str | None = None


class ExtractedSection(BaseModel):
    section_id: str
    asset_id: str
    filename: str
    location_label: str
    page_or_slide: int | None = None
    heading: str | None = None
    text: str = ""
    extraction_method: ExtractionMethodType = "pymupdf_text"
    confidence: Literal["high", "medium", "low"] = "high"
    is_scanned: bool = False
    warnings: list[str] = Field(default_factory=list)


class ProcessedDocumentResult(BaseModel):
    asset_id: str
    filename: str
    file_type: Literal["pdf", "docx", "pptx", "xlsx", "txt", "md", "unknown"]
    sha256: str = ""
    status: DocumentStatusType = "success"
    page_or_slide_count: int = 0
    scanned_pages: list[int] = Field(default_factory=list)
    tables_count: int = 0
    embedded_images_count: int = 0
    warnings: list[str] = Field(default_factory=list)
    error_code: str | None = None
    error_message: str | None = None
    sections: list[ExtractedSection] = Field(default_factory=list)
    tables: list[ExtractedTable] = Field(default_factory=list)


class SourcedEvidenceItem(BaseModel):
    statement: str
    source_asset_id: str
    source_filename: str
    source_location: str
    kind: Literal["fact", "interpretation", "recommendation"] = "fact"


class DocumentContradiction(BaseModel):
    topic: str
    source_a: str
    source_b: str
    detail: str


class DocumentTopicAssessment(BaseModel):
    asset_id: str
    filename: str
    subject: str
    relevant_to_primary_challenge: bool = True
    relevance_note: str = ""


class DocumentChallengeExtraction(BaseModel):
    central_societal_problem: str = ""
    context: str = ""
    affected_stakeholders: list[str] = Field(default_factory=list)
    underlying_causes: list[str] = Field(default_factory=list)
    existing_limitations: list[str] = Field(default_factory=list)
    consequences: list[str] = Field(default_factory=list)
    existing_efforts: list[str] = Field(default_factory=list)
    desired_outcome: str = ""
    evidence_items: list[SourcedEvidenceItem] = Field(default_factory=list)
    contradictions: list[DocumentContradiction] = Field(default_factory=list)
    unrelated_documents_detected: bool = False
    unrelated_reasons: list[str] = Field(default_factory=list)
    document_topics: list[DocumentTopicAssessment] = Field(default_factory=list)
    consolidated_challenge_description: str = ""
    uncertainty_notes: list[str] = Field(default_factory=list)


class DocumentEvidenceReference(BaseModel):
    claim: str
    source_asset_id: str
    source_filename: str
    section_or_page: str
    supporting_quote_or_summary: str


class DocumentAcademicClassification(BaseModel):
    document_type: Literal[
        "research_paper",
        "review_paper",
        "conference_paper",
        "thesis_dissertation",
        "technical_report",
        "policy_document",
        "legal_regulatory_document",
        "case_study",
        "institutional_report",
        "other",
    ] = "other"
    central_research_problem: str = ""
    primary_research_question: str = ""
    principal_contribution: str = ""
    primary_domain: str = ""
    primary_domain_label: str = ""
    secondary_domains: list[str] = Field(default_factory=list)
    secondary_domain_labels: list[str] = Field(default_factory=list)
    research_areas: list[str] = Field(default_factory=list)
    subdomains: list[str] = Field(default_factory=list)
    research_topics: list[str] = Field(default_factory=list)
    research_methods: list[str] = Field(default_factory=list)
    evidence_references: list[DocumentEvidenceReference] = Field(default_factory=list)
    classification_explanations: dict[str, str] = Field(default_factory=dict)
    uncertainty_state: Literal[
        "established",
        "tentative",
        "insufficient_content",
        "ambiguous_primary_discipline",
        "taxonomy_gap",
        "extraction_incomplete",
        "human_review_recommended",
    ] = "established"
    uncertainty_reasons: list[str] = Field(default_factory=list)
    taxonomy_gap_notes: str = ""
    extraction_completeness: Literal["complete", "partial", "minimal"] = "complete"
    taxonomy_version: str = "2.0.0"
    analysis_version: str = "doc_academic_v1"
    content_fingerprint: str = ""


class DocumentSummaryStats(BaseModel):
    documents_processed: int = 0
    pages_or_slides_processed: int = 0
    tables_extracted: int = 0
    scanned_pages_detected: int = 0
    successful_documents: int = 0
    partial_documents: int = 0
    failed_documents: int = 0
    warnings: list[str] = Field(default_factory=list)


class DocumentProcessResponse(BaseModel):
    submission_id: str
    extraction_version: str
    documents: list[ProcessedDocumentResult]
    summary_stats: DocumentSummaryStats
    extraction: DocumentChallengeExtraction | None = None
    academic_classification: DocumentAcademicClassification | None = None
    meta: dict = Field(default_factory=dict)
