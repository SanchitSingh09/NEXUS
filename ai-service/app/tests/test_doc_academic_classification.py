"""Independent evaluation tests for academic document understanding & domain classification."""

from __future__ import annotations

import asyncio
import base64
import json
from typing import Any
from unittest.mock import patch

import pytest

from app.llm.base import LLMClient, LLMMessage, LLMResult
from app.schemas.documents import (
    DocumentInputItem,
    DocumentProcessRequest,
    ExtractedSection,
    ProcessedDocumentResult,
)
from app.services.doc_intelligence import (
    DOC_ACADEMIC_ANALYSIS_VERSION,
    _DOC_CACHE,
    _build_document_context_for_llm,
    _classify_academic_documents,
    process_documents_pipeline,
)
from app.services.taxonomy import (
    TAXONOMY_VERSION,
    validate_academic_classification_against_taxonomy,
)


class _MockAcademicLLM(LLMClient):
    """Deterministic mock LLM inspecting context for evaluation without hardcoded production rules."""

    model = "mock-gemini-eval"

    async def generate(
        self,
        messages: list[LLMMessage],
        *,
        temperature: float = 0.2,
        max_tokens: int = 2048,
        json_schema: dict[str, Any] | None = None,
        stop: list[str] | None = None,
        seed: int | None = None,
        timeout: float = 60.0,
    ) -> LLMResult:
        prompt = messages[0].content
        if "Academic Document Understanding" in prompt:
            if "cryptographic auditability" in prompt.lower() or "federated learning" in prompt.lower():
                payload = {
                    "document_type": "research_paper",
                    "central_research_problem": "Verifying model integrity in federated learning without exposing private training data.",
                    "primary_research_question": "How can zero-knowledge proofs verify gradient updates with sub-second overhead?",
                    "principal_contribution": "A lightweight zero-knowledge aggregation protocol for privacy-preserving federated learning.",
                    "primary_domain": "digital-inclusion",
                    "primary_domain_label": "Technology & Digital Society",
                    "secondary_domains": ["healthcare-access"],
                    "secondary_domain_labels": ["Healthcare & Public Health"],
                    "subdomains": ["Cybersecurity, Data Privacy & AI Governance"],
                    "research_areas": ["Data Privacy & Protection", "Responsible AI Governance"],
                    "research_topics": ["Federated Learning", "Zero-Knowledge Proofs"],
                    "research_methods": ["Cryptographic Protocol Design", "Empirical Benchmark"],
                    "evidence_references": [
                        {
                            "claim": "Core contribution is cryptographic privacy in distributed ML.",
                            "source_asset_id": "asset-a",
                            "source_filename": "paper_a.txt",
                            "section_or_page": "Section 1",
                            "supporting_quote_or_summary": "Proposes zero-knowledge gradient verification.",
                        }
                    ],
                    "classification_explanations": {
                        "primary_domain": "Central methodology and contribution are cryptographic privacy and AI governance, not the clinical dataset example in the background."
                    },
                    "uncertainty_state": "established",
                    "uncertainty_reasons": [],
                    "taxonomy_gap_notes": "",
                }
            else:
                payload = {
                    "document_type": "research_paper",
                    "central_research_problem": "Removing excess fluoride from rural drinking water aquifers using bio-char adsorption.",
                    "primary_research_question": "What pyrolysis temperature maximizes fluoride adsorption capacity in bone char?",
                    "principal_contribution": "Low-cost household defluoridation filter validated across 40 rural handpumps.",
                    "primary_domain": "clean-water-sanitation",
                    "primary_domain_label": "Water & Environmental Resources",
                    "secondary_domains": [],
                    "secondary_domain_labels": [],
                    "subdomains": ["Groundwater Quality & Monitoring"],
                    "research_areas": ["Fluoride & Arsenic Remediation", "Groundwater Quality Monitoring"],
                    "research_topics": ["Adsorption Isotherms", "Defluoridation"],
                    "research_methods": ["Batch Adsorption Experiment", "Field Trial"],
                    "evidence_references": [
                        {
                            "claim": "Primary subject is rural groundwater fluoride remediation.",
                            "source_asset_id": "asset-b",
                            "source_filename": "paper_b.txt",
                            "section_or_page": "Section 1",
                            "supporting_quote_or_summary": "Evaluates fluoride removal in rural handpumps.",
                        }
                    ],
                    "classification_explanations": {
                        "primary_domain": "Experimentation and field validation target groundwater fluoride remediation."
                    },
                    "uncertainty_state": "established",
                    "uncertainty_reasons": [],
                    "taxonomy_gap_notes": "",
                }
        else:
            payload = {
                "central_societal_problem": "Challenge extracted from uploaded document.",
                "consolidated_challenge_description": "Consolidated challenge summary from uploaded document.",
            }
        return LLMResult(
            text=json.dumps(payload),
            parsed=payload,
            prompt_tokens=100,
            completion_tokens=80,
            model=self.model,
        )

    async def health_check(self) -> tuple[bool, str | None]:
        return True, self.model


def test_whole_document_sampling_preserves_methods_results_conclusion() -> None:
    """Long papers must not clip before Methodology, Results, and Conclusion."""
    sections = [
        ExtractedSection(
            section_id="s0",
            asset_id="a1",
            filename="long_paper.pdf",
            location_label="Page 1",
            heading="Abstract",
            text="Abstract: We introduce a novel membrane desalination architecture for brackish groundwater.",
            extraction_method="pymupdf_text",
            confidence="high",
        )
    ]
    for i in range(1, 10):
        sections.append(
            ExtractedSection(
                section_id=f"s{i}",
                asset_id="a1",
                filename="long_paper.pdf",
                location_label=f"Page {i + 1}",
                heading="Background & Related Work",
                text=("Background discussion on agricultural economics and rural policy context. " * 25),
                extraction_method="pymupdf_text",
                confidence="high",
            )
        )
    sections.append(
        ExtractedSection(
            section_id="s10",
            asset_id="a1",
            filename="long_paper.pdf",
            location_label="Page 11",
            heading="Methodology & Experimental Results",
            text="Methodology: Reverse osmosis thin-film composite membranes were tested at 15 bar.",
            extraction_method="pymupdf_text",
            confidence="high",
        )
    )
    sections.append(
        ExtractedSection(
            section_id="s11",
            asset_id="a1",
            filename="long_paper.pdf",
            location_label="Page 12",
            heading="Conclusion",
            text="Conclusion: Salt rejection reached 99.2% with 30% lower energy demand.",
            extraction_method="pymupdf_text",
            confidence="high",
        )
    )

    doc = ProcessedDocumentResult(
        asset_id="a1",
        filename="long_paper.pdf",
        file_type="pdf",
        status="success",
        page_or_slide_count=12,
        sections=sections,
    )
    ctx, sampled = _build_document_context_for_llm([doc], max_chars=7000)
    assert sampled is True
    assert "novel membrane desalination architecture" in ctx
    assert "Reverse osmosis thin-film composite membranes" in ctx
    assert "Salt rejection reached 99.2%" in ctx
    assert "omitted for token budget" in ctx


def test_taxonomy_validation_prunes_mismatched_hierarchy_and_flags_gap() -> None:
    """Validator must enforce parent-child consistency and recognize taxonomy gaps."""
    res_valid = validate_academic_classification_against_taxonomy(
        primary_domain="healthcare-access",
        primary_domain_label="Healthcare & Public Health",
        secondary_domains=["healthcare-access", "digital-inclusion"],
        subdomains=["Rural & Primary Healthcare", "Precision Agriculture"],
        research_areas=["Maternal & Child Health", "Soil Moisture Monitoring"],
    )
    assert res_valid["primary_domain"] == "healthcare-access"
    assert res_valid["secondary_domains"] == ["digital-inclusion"]
    assert "Rural & Primary Healthcare" in res_valid["subdomains"]
    assert "Precision Agriculture" not in res_valid["subdomains"]
    assert "Soil Moisture Monitoring" not in res_valid["research_areas"]
    assert res_valid["taxonomy_gap"] is False

    res_gap = validate_academic_classification_against_taxonomy(
        primary_domain="Quantum Gravity",
        primary_domain_label="Theoretical Physics",
        secondary_domains=[],
        subdomains=["Loop Quantum Gravity"],
        research_areas=["Spin Foam Models"],
    )
    assert res_gap["primary_domain"] == "unmapped"
    assert res_gap["taxonomy_gap"] is True


def test_insufficient_content_abstains_honestly() -> None:
    """Minimal text (< 120 chars) must abstain with insufficient_content without calling LLM."""
    doc = ProcessedDocumentResult(
        asset_id="a_short",
        filename="short.txt",
        file_type="txt",
        status="partial",
        page_or_slide_count=1,
        sections=[
            ExtractedSection(
                section_id="s0",
                asset_id="a_short",
                filename="short.txt",
                location_label="Line 1",
                text="Too short.",
                extraction_method="plain_text",
                confidence="low",
            )
        ],
    )
    cls, tin, tout, err = asyncio.run(
        _classify_academic_documents(
            client=_MockAcademicLLM(),
            docs=[doc],
            doc_context="Too short.",
            content_fingerprint="fp123",
            extraction_completeness="minimal",
            completeness_reasons=["Extracted document text is minimal or empty (< 120 characters)."],
        )
    )
    assert err is None
    assert tin == 0 and tout == 0
    assert cls is not None
    assert cls.uncertainty_state == "insufficient_content"
    assert cls.primary_domain == "unmapped"


def test_cross_document_isolation_and_fingerprinting() -> None:
    """Processing Paper A then Paper B must produce distinct classifications with no state leakage."""
    _DOC_CACHE.clear()
    paper_a = (
        b"Title: Zero-Knowledge Cryptographic Auditability for Federated Learning.\n"
        b"Abstract: Although federated learning is often motivated by hospital diagnostics, "
        b"our central contribution is a zero-knowledge proof protocol for cryptographic auditability "
        b"and privacy-preserving gradient verification in distributed machine learning."
    )
    paper_b = (
        b"Title: Bone-Char Adsorption for Rural Groundwater Fluoride Remediation.\n"
        b"Abstract: We investigate pyrolysis temperature effects on fluoride adsorption in rural handpumps, "
        b"validating a household defluoridation filter across 40 groundwater wells."
    )

    mock_client = _MockAcademicLLM()
    with patch("app.services.doc_intelligence.get_llm_client", return_value=mock_client):
        res_a = asyncio.run(
            process_documents_pipeline(
                DocumentProcessRequest(
                    submission_id="sub-eval-1",
                    documents=[
                        DocumentInputItem(
                            asset_id="asset-a",
                            filename="paper_a.txt",
                            mime_type="text/plain",
                            file_base64=base64.b64encode(paper_a).decode("ascii"),
                        )
                    ],
                    force_reprocess=True,
                )
            )
        )
        res_b = asyncio.run(
            process_documents_pipeline(
                DocumentProcessRequest(
                    submission_id="sub-eval-2",
                    documents=[
                        DocumentInputItem(
                            asset_id="asset-b",
                            filename="paper_b.txt",
                            mime_type="text/plain",
                            file_base64=base64.b64encode(paper_b).decode("ascii"),
                        )
                    ],
                    force_reprocess=True,
                )
            )
        )

    assert res_a.academic_classification is not None
    assert res_b.academic_classification is not None
    assert res_a.academic_classification.primary_domain == "digital-inclusion"
    assert res_b.academic_classification.primary_domain == "clean-water-sanitation"
    assert res_a.academic_classification.content_fingerprint != res_b.academic_classification.content_fingerprint
    assert res_a.academic_classification.taxonomy_version == TAXONOMY_VERSION
    assert res_a.academic_classification.analysis_version == DOC_ACADEMIC_ANALYSIS_VERSION
    assert len(res_a.academic_classification.evidence_references) == 1
    assert res_a.academic_classification.evidence_references[0].source_filename == "paper_a.txt"
