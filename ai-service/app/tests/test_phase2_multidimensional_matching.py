"""Phase 2 tests for multi-dimensional scoring v2.0, expert fairness, evidence coverage, and complementarity."""

from __future__ import annotations

from app.scoring.complementarity import analyze_complementary_expertise, extract_challenge_requirements
from app.scoring.final_score import DEFAULT_SCORING_CONFIG, compute_recency, score_candidates


def test_multidimensional_scoring_v2_and_expert_fairness() -> None:
    researcher = {
        "profile_id": "res-1",
        "profile_type": "researcher",
        "rerank_score": 0.9,
        "semantic_score": 0.85,
        "availability": "open",
        "profile_skills": [{"name": "Hydrogeology", "level": 5}, {"name": "Membrane Filtration", "level": 4}],
        "years": [2024, 2023],
        "chunks": [
            {"score": 0.88, "text": "Fluoride adsorption study", "metadata": {"source_type": "publication"}},
            {"score": 0.82, "text": "Rural aquifer mapping", "metadata": {"source_type": "publication"}},
            {"score": 0.78, "text": "Handpump pilot", "metadata": {"source_type": "project"}},
        ],
        "profile_row": {
            "research_areas": ["Groundwater Quality Monitoring", "Fluoride & Arsenic Remediation"],
            "orcid": "0000-0001-2345-6789",
        },
    }
    industry_expert = {
        "profile_id": "exp-1",
        "profile_type": "expert",
        "rerank_score": 0.85,
        "semantic_score": 0.82,
        "availability": "open",
        "profile_skills": [{"name": "Membrane Filtration", "level": 5}, {"name": "Plant Commissioning", "level": 5}],
        "years": [2024],
        "chunks": [
            {"score": 0.84, "text": "Municipal water treatment plant deployment", "metadata": {"source_type": "project"}},
        ],
        "profile_row": {
            "job_title": "Principal Water Treatment Engineer",
            "industry_sector": "Water Infrastructure",
            "years_experience": 14,
            "specialisations": ["Membrane Filtration", "Plant Commissioning"],
        },
    }

    scored = score_candidates(
        [researcher, industry_expert],
        required_skills=["Hydrogeology", "Membrane Filtration", "Plant Commissioning"],
        required_areas=["Groundwater Quality Monitoring", "Membrane Filtration", "Plant Commissioning"],
        urgency="high",
        config=DEFAULT_SCORING_CONFIG,
    )
    assert len(scored) == 2

    res_out = next(c for c in scored if c["profile_id"] == "res-1")
    exp_out = next(c for c in scored if c["profile_id"] == "exp-1")

    assert res_out["score_breakdown"]["weights_version"] == "v2.0"
    assert "publication_relevance" in res_out["score_breakdown"]["components"]
    assert res_out["score_breakdown"]["evidence_coverage"]["tier"] == "Strong coverage"

    # Industry expert without publications has publication_relevance in not_evaluated and still scores strongly
    assert "publication_relevance" in exp_out["score_breakdown"]["not_evaluated"]
    assert "experience_relevance" in exp_out["score_breakdown"]["components"]
    assert exp_out["final_score"] >= 0.55
    assert "not a collaboration probability" in exp_out["score_breakdown"]["note"].lower()


def test_contextual_recency_preserves_foundational_work() -> None:
    assert compute_recency([2025], current_year=2026) == 1.0
    assert compute_recency([2010], current_year=2026) == 0.3
    assert compute_recency([], current_year=2026) == 0.45


def test_complementary_expertise_and_uncovered_facets() -> None:
    reqs = extract_challenge_requirements(
        {
            "subdomain": "Public Transit",
            "structured": {
                "research_areas": ["Wheelchair Accessibility", "Acoustic Signalling", "Policy Governance"],
                "skills_needed": ["Transit Engineering"],
            },
        },
        {"domain": "urban-mobility", "required_skills": ["Transit Engineering"]},
    )

    cands = [
        {
            "profile_id": "lead-1",
            "profile_skills": [{"name": "Transit Engineering"}],
            "profile_row": {"research_areas": ["Wheelchair Accessibility"]},
            "chunks": [],
            "score_breakdown": {"components": {"research_expertise": 0.9}},
        },
        {
            "profile_id": "comp-2",
            "profile_skills": [],
            "profile_row": {"research_areas": ["Acoustic Signalling"]},
            "chunks": [],
            "score_breakdown": {"components": {"research_expertise": 0.8}},
        },
    ]

    enriched, uncovered = analyze_complementary_expertise(reqs, cands)
    assert "Acoustic Signalling" in enriched[1]["score_breakdown"]["complementarity"]["complementary_to_lead"]
    assert "Policy Governance" in uncovered
