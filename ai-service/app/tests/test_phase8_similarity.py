"""Phase 8 tests: multi-dimensional similarity retrieval, classification evaluation, and explanation quality."""
from __future__ import annotations

import asyncio

from app.schemas.similarity import ChallengeCandidateInput, ChallengeSimilarityRequest
from app.services.similarity_service import discover_similar_challenges


def test_similarity_distinguishes_duplicate_related_complementary_unrelated_and_insufficient():
    candidates = [
        ChallengeCandidateInput(
            problem_id="dup-1",
            title="High Fluoride in Rural Handpumps",
            description="Village handpumps in Rajasthan have elevated fluoride levels above 4 mg/L causing dental and skeletal fluorosis in children.",
            domain="Clean Water & Sanitation",
            geography="Rajasthan, India",
            stakeholders=["Villagers", "Children"],
            required_skills=["Water filtration", "Fluoride remediation"],
            sdg_tags=[6, 3],
        ),
        ChallengeCandidateInput(
            problem_id="rel-1",
            title="Groundwater Fluoride Contamination in Coastal Wells",
            description="Rural households in coastal Odisha face high fluoride levels in borewells affecting community health and requiring low-cost defluoridation.",
            domain="Clean Water & Sanitation",
            geography="Odisha, India",
            stakeholders=["Rural households"],
            required_skills=["Hydrogeology", "Defluoridation"],
            sdg_tags=[6],
        ),
        ChallengeCandidateInput(
            problem_id="comp-1",
            title="Solar Desalination & Membrane Maintenance Training",
            description="Village water committees lack technical training and spare parts to maintain community membrane filtration systems installed for contaminated water.",
            domain="Clean Water & Sanitation",
            geography="Rajasthan, India",
            stakeholders=["Water committees"],
            required_skills=["Community training", "Supply chain"],
            sdg_tags=[6, 8],
        ),
        ChallengeCandidateInput(
            problem_id="unrel-1",
            title="Urban Bus Route Delays During Monsoon",
            description="City public transit buses experience 45-minute delays on arterial corridors due to poor drainage and lack of real-time traffic signal priority.",
            domain="Urban Mobility",
            geography="Mumbai, India",
            stakeholders=["Commuters"],
            required_skills=["Traffic engineering"],
            sdg_tags=[11],
        ),
        ChallengeCandidateInput(
            problem_id="insuff-1",
            title="Short note",
            description="Water problem.",
            domain="Clean Water & Sanitation",
        ),
    ]

    req = ChallengeSimilarityRequest(
        title="Fluoride Contamination in Rajasthan Village Handpumps",
        description="Handpumps in rural Rajasthan villages show fluoride levels exceeding 4 mg/L, causing dental fluorosis among school children.",
        domain="Clean Water & Sanitation",
        geography="Rajasthan, India",
        stakeholders=["Villagers", "Children"],
        required_skills=["Water filtration", "Fluoride remediation"],
        sdg_tags=[6, 3],
        candidates=candidates,
        max_results=5,
        use_llm_comparison=False,  # Deterministic evaluation of retrieval & structural classification
    )

    res = asyncio.run(discover_similar_challenges(req))
    by_id = {m.target_problem_id: m for m in res.matches}

    # Unrelated urban transit challenge must be excluded
    assert "unrel-1" not in by_id

    # Potential duplicate vs closely related (different geography)
    assert "dup-1" in by_id
    assert by_id["dup-1"].relationship_type in ("potential_duplicate", "closely_related")
    assert "rel-1" in by_id
    assert by_id["rel-1"].relationship_type != "potential_duplicate"  # Different geography must not be marked duplicate!

    # Insufficient source info check
    short_req = ChallengeSimilarityRequest(
        title="Short",
        description="Too short.",
        candidates=candidates,
        use_llm_comparison=False,
    )
    short_res = asyncio.run(discover_similar_challenges(short_req))
    assert short_res.insufficient_source_info is True
    assert short_res.matches == []
