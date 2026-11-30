"""Phase 1 tests for field-level provenance, expertise evidence, and conservative entity resolution."""

from __future__ import annotations

from app.retrieval.provenance import classify_field_provenance, evaluate_expertise_support_python
from app.services.entity_resolution import deduplicate_publication_key, resolve_author_conservatively


def test_field_level_provenance_distinguishes_retrieval_from_verification() -> None:
    oax = classify_field_provenance(
        field_name="institution",
        source_provider="openalex",
        has_external_id=True,
    )
    assert oax["verification_status"] == "externally_sourced"
    assert oax["is_independently_verified"] is False

    ror = classify_field_provenance(
        field_name="institution",
        source_provider="ror",
        has_external_id=True,
    )
    assert ror["verification_status"] == "independently_verified"
    assert ror["is_independently_verified"] is True

    seed = classify_field_provenance(
        field_name="publication",
        source_provider="openalex",
        is_demonstration_seed=True,
    )
    assert seed["verification_status"] == "demonstration_seed"


def test_conservative_author_resolution_blocks_name_only_merge() -> None:
    same_name_only = resolve_author_conservatively(
        {"name": "Aditya Sharma", "institution": "IIT Delhi"},
        {"name": "Aditya Sharma", "institution": "IIT Bombay"},
    )
    assert same_name_only.action == "keep_separate"
    assert same_name_only.link_status == "ambiguous"

    same_name_inst = resolve_author_conservatively(
        {"name": "Aditya Sharma", "institution": "IIT Delhi"},
        {"name": "Aditya Sharma", "institution": "IIT Delhi"},
    )
    assert same_name_inst.action == "flag_for_review"
    assert same_name_inst.link_status == "suggested"

    exact_orcid = resolve_author_conservatively(
        {"name": "A. Sharma", "orcid": "0000-0001-2345-6789"},
        {"name": "Aditya Sharma", "orcid": "0000-0001-2345-6789"},
    )
    assert exact_orcid.action == "confirmed_match"
    assert exact_orcid.link_status == "confirmed"


def test_publication_deduplication_prefers_doi_and_openalex_over_title() -> None:
    k1 = deduplicate_publication_key({"doi": "https://doi.org/10.1000/xyz", "title": "Paper A"})
    k2 = deduplicate_publication_key({"doi": "10.1000/XYZ", "title": "Paper A (Updated)"})
    assert k1 == k2 == "doi:10.1000/xyz"

    t1 = deduplicate_publication_key({"title": "Water Filtration", "year": 2023, "venue": "Journal A"})
    t2 = deduplicate_publication_key({"title": "Water Filtration", "year": 2024, "venue": "Journal B"})
    assert t1 != t2


def test_expertise_support_levels_python() -> None:
    assert (
        evaluate_expertise_support_python([{"evidence_type": "user_statement"}])["support_level"]
        == "self_declared"
    )
    assert (
        evaluate_expertise_support_python([{"evidence_type": "publication", "source_provider": "openalex"}])[
            "support_level"
        ]
        == "publication_supported"
    )
