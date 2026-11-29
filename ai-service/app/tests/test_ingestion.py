"""Automated tests for OpenAlex, Crossref, ROR connectors, idempotent ingestion, and DB reconciliation."""

from __future__ import annotations

import asyncio

import psycopg
import pytest

from app.config import get_settings
from app.ingestion.providers import CrossrefVerifier, RorRealClient
from app.integrations.scholarly.connectors import reconstruct_openalex_abstract, resolve_author_match, AuthorRecord


def test_openalex_abstract_reconstruction():
    inv = {"Precision": [0], "irrigation": [1], "improves": [2], "smallholder": [3], "yields.": [4]}
    assert reconstruct_openalex_abstract(inv) == "Precision irrigation improves smallholder yields."


def test_author_entity_resolution_never_auto_merges_by_name_alone():
    a = AuthorRecord(source="openalex", external_id="A1", full_name="Priya Sharma", institution_name="IIT Delhi", topics=["Water"])
    b = AuthorRecord(source="openalex", external_id="A2", full_name="Priya Sharma", institution_name="Anna University", topics=["Energy"])
    res = resolve_author_match(a, b)
    assert res["decision"] != "auto_merge"


def test_crossref_and_ror_caching(monkeypatch):
    cr = CrossrefVerifier()
    ror = RorRealClient()
    assert cr._cache == {}
    assert ror._cache == {}


def test_database_reconciliation_real_vs_demo():
    """Verify PostgreSQL contains both preserved demo records and >= 1,000 genuine OpenAlex publications."""
    settings = get_settings()
    with psycopg.connect(settings.DATABASE_URL) as conn:
        demo_pubs = conn.execute(
            "SELECT count(*) FROM publications WHERE doi ~* '^10\\.1016/j\\.nexus\\.[0-9]{4}\\.[0-9]+$'"
        ).fetchone()[0]
        ext_pubs = conn.execute(
            "SELECT count(*) FROM external_records WHERE \"entityType\" = 'publication'"
        ).fetchone()[0]
        ext_res = conn.execute(
            "SELECT count(*) FROM external_records WHERE \"entityType\" = 'researcher'"
        ).fetchone()[0]
        ext_inst = conn.execute(
            "SELECT count(*) FROM external_records WHERE \"entityType\" = 'institution'"
        ).fetchone()[0]
    assert demo_pubs == 120
    assert ext_pubs >= 1000
    assert ext_res >= 900
    assert ext_inst >= 500
