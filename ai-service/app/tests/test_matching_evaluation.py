"""Evaluation & regression tests for evidence-based collaborator discovery, provenance, and thresholds."""

from __future__ import annotations

import math

from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.retrieval.provenance import classify_record_provenance, qualitative_match_strength


def test_provenance_classification_distinguishes_seed_external_and_user():
    seed = classify_record_provenance(
        email="researcher.sofia@example.com",
        orcid="0000-0003-2145-8812",
        dois=["10.1016/j.nexus.2022.1000"],
    )
    assert seed["provenance_status"] == "demonstration_seed"
    assert seed["is_verified"] is False

    ext = classify_record_provenance(
        email="faculty@university.edu",
        orcid="0000-0002-1825-0097",
        dois=["10.1021/acs.est.3c01234"],
        external_source="openalex",
    )
    assert ext["provenance_status"] == "verified_external"
    assert ext["is_verified"] is True

    usr = classify_record_provenance(
        email="dr.patel@institute.org",
        orcid=None,
        dois=[],
    )
    assert usr["provenance_status"] == "user_submitted"
    assert usr["is_verified"] is False


def test_qualitative_match_strength_penalizes_low_evidence():
    strong = qualitative_match_strength(0.78, low_evidence=False)
    assert strong["category"] == "Strong relevance"

    weak = qualitative_match_strength(0.50, low_evidence=True)
    assert weak["category"] == "Insufficient evidence"


def test_search_profiles_honest_no_match_and_retrieval_metrics():
    """Verify minimum relevance threshold (no-match on unrelated query) + Precision@5 / NDCG@5 on indexed data."""
    secret = get_settings().SERVICE_SHARED_SECRET
    headers = {"X-Service-Token": secret}

    with TestClient(app) as tc:
        # 1. Unrelated gibberish query should return 0 results, not pad to k=10
        empty_res = tc.post(
            "/ai/v1/search/profiles",
            json={"query": "zxqvbnm qwertyuiop asdfghjkl", "mode": "hybrid", "k": 10},
            headers=headers,
        )
        assert empty_res.status_code == 200
        empty_data = empty_res.json()
        assert empty_data["results"] == []
        assert empty_data["meta"]["no_satisfactory_matches"] is True

        # 2. Domain-specific queries against real indexed PostgreSQL + FAISS/BM25 records
        eval_queries = [
            ("groundwater fluoride arsenic contamination rural handpumps", {"water", "groundwater", "aquifer", "fluoride", "hydro", "sanitation", "wash"}),
            ("precision agriculture soil moisture irrigation crop yield", {"agriculture", "soil", "crop", "irrigation", "agronomy", "farm"}),
            ("rural maternal health primary care vaccine cold chain", {"health", "maternal", "clinic", "medical", "epidemiology", "immunisation"}),
        ]
        precisions: list[float] = []
        ndcgs: list[float] = []

        for q, expected_terms in eval_queries:
            res = tc.post(
                "/ai/v1/search/profiles",
                json={"query": q, "mode": "hybrid", "k": 5, "include_evidence": True, "explain": True},
                headers=headers,
            )
            assert res.status_code == 200
            hits = res.json()["results"]
            assert len(hits) > 0, f"Expected relevant hits for query: {q}"

            rels: list[int] = []
            for h in hits:
                assert "provenance" in h
                assert "match_strength" in h
                blob = " ".join(
                    [
                        h.get("headline") or "",
                        h.get("subtitle") or "",
                        " ".join(ch.get("text_snippet", "") for ch in h.get("supporting_chunks", [])),
                        " ".join(h.get("matched_keywords", [])),
                    ]
                ).lower()
                rels.append(1 if any(t in blob for t in expected_terms) else 0)

            p_at_k = sum(rels) / len(rels)
            dcg = sum(r / math.log2(idx + 2) for idx, r in enumerate(rels))
            ideal = sorted(rels, reverse=True)
            idcg = sum(r / math.log2(idx + 2) for idx, r in enumerate(ideal)) or 1.0
            precisions.append(p_at_k)
            ndcgs.append(dcg / idcg)

        mean_p5 = sum(precisions) / len(precisions)
        mean_ndcg5 = sum(ndcgs) / len(ndcgs)
        assert mean_p5 >= 0.70, f"Mean Precision@5 {mean_p5:.2f} below 0.70"
        assert mean_ndcg5 >= 0.75, f"Mean NDCG@5 {mean_ndcg5:.2f} below 0.75"
