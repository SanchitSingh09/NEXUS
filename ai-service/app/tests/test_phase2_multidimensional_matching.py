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


def test_extract_challenge_requirements_prioritizes_user_confirmed_intent() -> None:
    """User-confirmed final_values must take precedence over raw AI suggestion guesses."""
    reqs = extract_challenge_requirements(
        {
            "subdomain": "Groundwater Governance",
            "structured": {
                "ai_suggestion": {
                    "required_skills": ["Machine Learning", "Cloud Architecture"],
                    "research_areas": ["Data Mining"],
                },
                "final_values": {
                    "required_skills": ["Participatory Hydrology", "Community Water Policy"],
                    "research_areas": ["Aquifer Management"],
                },
            },
        },
        {"domain": "water", "required_skills": ["Machine Learning"]},
    )

    assert reqs["required_skills"] == ["Participatory Hydrology", "Community Water Policy"]
    assert reqs["confirmed_skills"] == ["Participatory Hydrology", "Community Water Policy"]
    assert reqs["suggested_skills"] == []
    assert reqs["is_user_confirmed"] is True
    assert "Participatory Hydrology" in reqs["distinct_facets"]
    assert "Machine Learning" not in reqs["distinct_facets"]


def test_scoring_is_peer_invariant_against_weak_and_strong_candidates() -> None:
    """A fixed candidate must receive the exact same score and breakdown regardless of surrounding peers."""
    cand_fixed = {
        "profile_id": "fixed-target",
        "profile_type": "researcher",
        "rerank_score": 0.75,
        "semantic_score": 0.70,
        "availability": "open",
        "profile_skills": [{"name": "Hydrology", "level": 4}],
        "years": [2023],
        "chunks": [
            {"score": 0.72, "text": "Aquifer recharge investigation", "metadata": {"source_type": "publication"}},
        ],
        "profile_row": {
            "research_areas": ["Groundwater Hydrology"],
        },
    }
    cand_weaker = {
        "profile_id": "weaker-peer",
        "profile_type": "researcher",
        "rerank_score": 0.15,
        "semantic_score": 0.20,
        "availability": "limited",
        "profile_skills": [{"name": "General Science", "level": 1}],
        "years": [2012],
        "chunks": [],
        "profile_row": {"research_areas": ["Basic Science"]},
    }
    cand_stronger = {
        "profile_id": "stronger-peer",
        "profile_type": "researcher",
        "rerank_score": 0.98,
        "semantic_score": 0.95,
        "availability": "open",
        "profile_skills": [{"name": "Hydrology", "level": 5}],
        "years": [2025],
        "chunks": [
            {"score": 0.96, "text": "National aquifer survey", "metadata": {"source_type": "publication"}},
            {"score": 0.94, "text": "Hydrological pilot", "metadata": {"source_type": "project"}},
        ],
        "profile_row": {
            "research_areas": ["Groundwater Hydrology", "Water Quality"],
            "orcid": "0000-0002-9999-1111",
        },
    }

    req_skills = ["Hydrology"]
    req_areas = ["Groundwater Hydrology"]

    # 1. Evaluated alone
    res_alone = score_candidates([cand_fixed], required_skills=req_skills, required_areas=req_areas)
    # 2. Evaluated alongside weaker candidate
    res_with_weak = score_candidates([cand_fixed, cand_weaker], required_skills=req_skills, required_areas=req_areas)
    # 3. Evaluated alongside stronger candidate
    res_with_strong = score_candidates([cand_fixed, cand_stronger], required_skills=req_skills, required_areas=req_areas)

    target_alone = res_alone[0]
    target_with_weak = next(c for c in res_with_weak if c["profile_id"] == "fixed-target")
    target_with_strong = next(c for c in res_with_strong if c["profile_id"] == "fixed-target")

    # Scores must be strictly invariant to peer composition
    assert target_alone["final_score"] == target_with_weak["final_score"] == target_with_strong["final_score"]
    assert target_alone["score_breakdown"]["components"] == target_with_weak["score_breakdown"]["components"] == target_with_strong["score_breakdown"]["components"]
    assert target_alone["score_breakdown"]["evaluated_weight_mass"] == target_with_weak["score_breakdown"]["evaluated_weight_mass"] == target_with_strong["score_breakdown"]["evaluated_weight_mass"]
    assert target_alone["score_breakdown"]["components"]["relevance"] == 0.75


def test_missing_rerank_score_treated_as_not_evaluated_without_rrf_bias() -> None:
    """When reranking is absent (NoneReranker), relevance must be 'not_evaluated' and active weights renormalized."""
    cand_no_rerank = {
        "profile_id": "p-norerank",
        "profile_type": "researcher",
        "rerank_score": None,  # no reranker ran or fallback triggered
        "semantic_score": 0.70,
        "availability": "open",
        "profile_skills": [{"name": "Hydrology", "level": 4}],
        "years": [2023],
        "chunks": [
            {"score": 0.72, "text": "Aquifer recharge investigation", "metadata": {"source_type": "publication"}},
        ],
        "profile_row": {
            "research_areas": ["Groundwater Hydrology"],
        },
    }
    scored = score_candidates([cand_no_rerank], required_skills=["Hydrology"], required_areas=["Groundwater Hydrology"])
    assert len(scored) == 1
    bd = scored[0]["score_breakdown"]
    assert "relevance" in bd["not_evaluated"]
    assert "relevance" not in bd["weights"]
    assert 0.0 < bd["evaluated_weight_mass"] <= 1.0
    assert 0.0 < scored[0]["final_score"] <= 1.0


def test_hybrid_reranker_disabled_with_informative_rejection() -> None:
    """Hybrid reranking must be rejected with an explanatory ValueError per architectural requirements."""
    import pytest
    from app.retrieval.rerank import get_reranker, HybridReranker

    with pytest.raises(ValueError, match="Hybrid reranking is disabled"):
        get_reranker("hybrid", model_name="dummy", max_length=128, agg_mode="max")

    hr = HybridReranker()
    with pytest.raises(ValueError, match="Hybrid reranking is disabled"):
        import asyncio
        asyncio.run(hr.rerank("water", []))

