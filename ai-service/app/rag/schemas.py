from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

ClaimType = Literal[
    "skill_match",
    "relevant_experience",
    "domain_knowledge",
    "availability",
    "engagement_type",
]
ClaimStrength = Literal["strong", "moderate", "weak"]
SuggestedRole = Literal[
    "lead_researcher",
    "domain_advisor",
    "pilot_partner",
    "mentor",
    "funder",
    "data_provider",
    "none",
]


class Claim(BaseModel):
    text: str = Field(min_length=5, max_length=400)
    evidence_ids: list[str] = Field(min_length=1, max_length=3)
    claim_type: ClaimType
    strength: ClaimStrength

    @model_validator(mode="after")
    def _validate_claim(self) -> Claim:
        words = self.text.split()
        if len(words) > 40:
            raise ValueError(f"Claim exceeds 40 words ({len(words)})")
        if len(set(self.evidence_ids)) != len(self.evidence_ids):
            raise ValueError("Duplicate evidence_ids in claim")
        return self


class MatchExplanation(BaseModel):
    fit_summary: str = Field(min_length=5, max_length=600)
    claims: list[Claim] = Field(default_factory=list, max_length=5)
    gaps: list[str] = Field(default_factory=list, max_length=3)
    suggested_role: SuggestedRole = "none"
    insufficient_evidence: bool = False

    @model_validator(mode="after")
    def _validate_explanation(self) -> MatchExplanation:
        words = self.fit_summary.split()
        if len(words) > 60:
            raise ValueError(f"fit_summary exceeds 60 words ({len(words)})")
        if self.insufficient_evidence and len(self.claims) > 0:
            raise ValueError("insufficient_evidence=True requires claims=[]")
        return self


def validate_explanation_citations(expl: MatchExplanation, valid_ids: set[str]) -> list[str]:
    """Return list of invalid/missing citation errors (empty if all valid)."""
    errors: list[str] = []
    for idx, claim in enumerate(expl.claims):
        if not claim.evidence_ids:
            errors.append(f"claim[{idx}] has no evidence_ids")
        for eid in claim.evidence_ids:
            if eid not in valid_ids:
                errors.append(f"claim[{idx}] cites unknown evidence id '{eid}'")
    return errors
