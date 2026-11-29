"""Pydantic schemas & centralized limits for Phase 6 Guided Challenge Creation."""
from __future__ import annotations

import os
from typing import Literal
from pydantic import BaseModel, Field


GUIDED_PROMPT_VERSION = "6.0.0"
GUIDED_SCHEMA_VERSION = "6.0.0"


def get_guided_limits() -> dict[str, int]:
    return {
        "max_questions_per_session": max(1, int(os.getenv("GUIDED_MAX_QUESTIONS", "5"))),
        "max_followup_rounds": max(1, int(os.getenv("GUIDED_MAX_ROUNDS", "2"))),
        "max_question_length": max(80, int(os.getenv("GUIDED_MAX_QUESTION_CHARS", "280"))),
        "max_answer_length": max(200, int(os.getenv("GUIDED_MAX_ANSWER_CHARS", "2000"))),
        "max_context_chars": max(2000, int(os.getenv("GUIDED_MAX_CONTEXT_CHARS", "18000"))),
    }


QuestionInputType = Literal[
    "free_text",
    "single_select",
    "multi_select",
    "numeric_approx",
    "optional_geography",
    "existing_efforts",
]

QuestionPriority = Literal[
    "essential_clarification",
    "high_value_context",
    "optional_enhancement",
]

AssessmentStatusType = Literal[
    "sufficiently_described",
    "additional_context_would_help",
    "important_information_missing",
    "requires_clarification",
    "insufficient_information",
]

ReadinessStatusType = Literal[
    "ready_for_analysis",
    "suitable_with_limited_context",
    "additional_information_recommended",
    "requires_clarification",
]


class QAPair(BaseModel):
    question_id: str
    question_text: str
    answer: str = ""
    skipped: bool = False


class GuidedQuestion(BaseModel):
    question_id: str
    question_text: str
    purpose: str = ""
    relevance_explanation: str = ""
    input_type: QuestionInputType = "free_text"
    required: bool = False
    can_skip: bool = True
    suggested_choices: list[str] = Field(default_factory=list)
    validation_hint: str | None = None
    associated_gap: str = ""
    priority: QuestionPriority = "high_value_context"


class GuidedAssessLLMOutput(BaseModel):
    assessment_status: AssessmentStatusType = "additional_context_would_help"
    assessment_summary: str = ""
    identified_gaps: list[str] = Field(default_factory=list)
    questions: list[GuidedQuestion] = Field(default_factory=list)
    should_stop_questioning: bool = False


class GuidedAssessRequest(BaseModel):
    submission_id: str | None = None
    description: str = Field(min_length=10, max_length=25000)
    language_code: str = "en"
    previous_qa: list[QAPair] = Field(default_factory=list)
    round_number: int = Field(default=1, ge=1, le=5)
    force_reprocess: bool = False


class GuidedAssessResponse(BaseModel):
    assessment_status: AssessmentStatusType
    assessment_summary: str
    identified_gaps: list[str] = Field(default_factory=list)
    questions: list[GuidedQuestion] = Field(default_factory=list)
    should_stop_questioning: bool = False
    content_fingerprint: str
    meta: dict = Field(default_factory=dict)


class GuidedImproveLLMOutput(BaseModel):
    improved_description: str = ""
    change_summary: list[str] = Field(default_factory=list)
    uncertainty_notes: list[str] = Field(default_factory=list)
    readiness_status: ReadinessStatusType = "ready_for_analysis"
    readiness_summary: str = ""


class GuidedImproveRequest(BaseModel):
    description: str = Field(min_length=10, max_length=25000)
    language_code: str = "en"
    qa_pairs: list[QAPair] = Field(default_factory=list)
    force_reprocess: bool = False


class GuidedImproveResponse(BaseModel):
    improved_description: str
    change_summary: list[str] = Field(default_factory=list)
    uncertainty_notes: list[str] = Field(default_factory=list)
    readiness_status: ReadinessStatusType
    readiness_summary: str
    content_fingerprint: str
    meta: dict = Field(default_factory=dict)
