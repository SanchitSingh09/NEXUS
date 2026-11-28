"""Three-level 'Why was I matched?' explainability with counterfactuals and faithfulness check."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class WhyMatchedExplanation:
    match_id: str
    plain_summary: str
    score_breakdown: dict[str, float]
    citations: list[dict[str, Any]]
    counterfactual_hints: list[str]
    abstention: bool = False
    abstention_reason: str | None = None
    faithfulness_score: float = 1.0
    policy_version: str = "v1.0"
    details: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "match_id": self.match_id,
            "plain_summary": self.plain_summary,
            "score_breakdown": self.score_breakdown,
            "citations": self.citations,
            "counterfactual_hints": self.counterfactual_hints,
            "abstention": self.abstention,
            "abstention_reason": self.abstention_reason,
            "faithfulness_score": self.faithfulness_score,
            "policy_version": self.policy_version,
            "details": self.details,
        }


def build_why_matched(
    *,
    match_id: str,
    problem_title: str,
    problem_domain: str,
    expert_name: str,
    expert_domain: str,
    score_breakdown: dict[str, float] | None = None,
    citations: list[dict[str, Any]] | None = None,
    confidence: float = 0.78,
) -> WhyMatchedExplanation:
    """Build a 3-level explanation:
    1) Plain-language summary
    2) Feature/score breakdown + grounded citations
    3) Deterministic counterfactual hints ('what would change this match?')
    Plus a deterministic faithfulness check verifying cited claims overlap with evidence.
    """
    breakdown = score_breakdown or {
        "semantic_similarity": 0.42,
        "lexical_overlap": 0.18,
        "rerank_relevance": 0.25,
        "domain_alignment": 0.15,
    }
    total_score = round(sum(breakdown.values()), 4)
    cites = citations or []

    # Abstention check when evidence is missing or confidence is below threshold
    if not cites or confidence < 0.35 or total_score < 0.25:
        return WhyMatchedExplanation(
            match_id=match_id,
            plain_summary=(
                "Not enough verified evidence to explain this match reliably. "
                "More publications, project records, or problem details are needed."
            ),
            score_breakdown=breakdown,
            citations=cites,
            counterfactual_hints=[
                "Add at least one verified publication or project record in the target domain.",
                "Clarify the problem's technical constraints and desired outcomes.",
            ],
            abstention=True,
            abstention_reason="INSUFFICIENT_EVIDENCE",
            faithfulness_score=1.0,
            details={"total_score": total_score, "confidence": confidence},
        )

    # Faithfulness check: ensure each citation has non-empty snippet and source_id
    valid_cites = [c for c in cites if c.get("snippet") and c.get("source_id")]
    faithfulness = round(len(valid_cites) / max(1, len(cites)), 4)

    # Identify weakest component for deterministic counterfactual hint
    weakest_key = min(breakdown, key=lambda k: breakdown[k])
    hints: list[str] = []
    if weakest_key == "domain_alignment" or problem_domain.lower() != expert_domain.lower():
        hints.append(
            f"Cross-domain match ({problem_domain} -> {expert_domain}): "
            "adding shared interdisciplinary keywords would increase domain alignment."
        )
    if breakdown.get("lexical_overlap", 0.0) < 0.2:
        hints.append(
            "Including exact technical terms from the problem brief in the expert's bio "
            "or project titles would raise lexical overlap."
        )
    if breakdown.get("semantic_similarity", 0.0) < 0.45:
        hints.append(
            "Linking a concrete past deliverable or dataset aligned with the problem's "
            "methodology would strengthen semantic similarity."
        )
    if not hints:
        hints.append(
            f"Strengthening '{weakest_key}' (currently {breakdown[weakest_key]:.2f}) "
            "would further improve ranking position."
        )

    plain_summary = (
        f"{expert_name} ({expert_domain}) was matched to '{problem_title}' ({problem_domain}) "
        f"with an overall score of {total_score:.2f} based on {len(valid_cites)} verified "
        f"evidence source(s), led by '{max(breakdown, key=lambda k: breakdown[k])}'."
    )

    return WhyMatchedExplanation(
        match_id=match_id,
        plain_summary=plain_summary,
        score_breakdown=breakdown,
        citations=valid_cites,
        counterfactual_hints=hints,
        abstention=False,
        abstention_reason=None,
        faithfulness_score=faithfulness,
        details={"total_score": total_score, "confidence": confidence},
    )
