"""Pydantic schemas for Phase 8 Challenge Similarity & Relationship Discovery."""
from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


SIMILARITY_COMPARISON_VERSION = "8.0.0"

RelationshipType = Literal[
    "potential_duplicate",
    "closely_related",
    "complementary",
    "broadly_associated",
    "unrelated",
    "insufficient_evidence",
]


class ChallengeCandidateInput(BaseModel):
    problem_id: str
    title: str
    description: str
    canonical_text: str | None = None
    domain: str | None = None
    subdomain: str | None = None
    geography: str | None = None
    stakeholders: list[str] = Field(default_factory=list)
    required_skills: list[str] = Field(default_factory=list)
    sdg_tags: list[int] = Field(default_factory=list)
    desired_outcome: str | None = None
    urgency: str | None = None
    visibility: str = "public"
    created_at: str | None = None
    is_demonstration: bool = False


class ChallengeSimilarityRequest(BaseModel):
    source_problem_id: str | None = None
    title: str = ""
    description: str = Field(min_length=10, max_length=25000)
    canonical_text: str | None = None
    domain: str | None = None
    subdomain: str | None = None
    geography: str | None = None
    stakeholders: list[str] = Field(default_factory=list)
    required_skills: list[str] = Field(default_factory=list)
    sdg_tags: list[int] = Field(default_factory=list)
    desired_outcome: str | None = None
    candidates: list[ChallengeCandidateInput] = Field(default_factory=list)
    max_results: int = Field(default=5, ge=1, le=20)
    use_llm_comparison: bool = True
    force_reprocess: bool = False


class ComparisonFieldRow(BaseModel):
    dimension: str
    source_value: str
    target_value: str
    status: Literal["shared", "different", "not_specified", "insufficient_evidence"]


class RelationshipExplanation(BaseModel):
    shared_problem: str | None = None
    shared_objectives: str | None = None
    common_stakeholders: list[str] = Field(default_factory=list)
    common_research_areas: list[str] = Field(default_factory=list)
    contextual_similarities: list[str] = Field(default_factory=list)
    important_differences: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    reason: str = ""
    facts_in_both: list[str] = Field(default_factory=list)
    uncertain_interpretations: list[str] = Field(default_factory=list)


class ChallengeRelationshipMatch(BaseModel):
    target_problem_id: str
    title: str
    short_description: str
    domain: str | None = None
    geography: str | None = None
    visibility: str = "public"
    created_at: str | None = None
    is_demonstration: bool = False
    relationship_type: RelationshipType
    discovery_method: str = "hybrid_semantic_structured"
    explanation: RelationshipExplanation
    comparison_rows: list[ComparisonFieldRow] = Field(default_factory=list)


class ChallengeSimilarityResponse(BaseModel):
    source_fingerprint: str
    comparison_version: str
    matches: list[ChallengeRelationshipMatch] = Field(default_factory=list)
    insufficient_source_info: bool = False
    meta: dict = Field(default_factory=dict)
