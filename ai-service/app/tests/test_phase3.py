import numpy as np

from app.embeddings.service import EmbeddingService, get_model_spec
from app.models.loader import load_all_models
from app.retrieval.bm25 import BM25Index
from app.retrieval.chunkers import get_chunker
from app.retrieval.documents import (
    SourceDocument,
    build_profile_bio_document,
)
from app.retrieval.fusion import aggregate_profiles, rrf_fuse
from app.retrieval.vectorstore.base import VectorItem, VectorStore
from app.retrieval.vectorstore.chroma_store import ChromaStore
from app.retrieval.vectorstore.faiss_store import FaissStore
from eval.chunking_experiment import compute_metrics


def setup_module():
    load_all_models()


def test_document_builder_name_exclusion_pii_and_determinism():
    row = {
        "id": "prof-1",
        "profile_type": "researcher",
        "title": "Associate Professor",
        "department": "Water Engineering",
        "research_areas": ["Groundwater", "Fluoride Filtration"],
        "skills": ["Water Resources Engineering", "GIS Mapping"],
        "bio": "Contact Dr. Aditya Sharma at aditya@example.com or +91-98765-43210 for borewell data.",
        "institution_id": "inst-1",
        "country": "India",
        "city": "New Delhi",
        "availability": "open",
        "languages": ["English"],
    }
    doc1 = build_profile_bio_document(row)
    doc2 = build_profile_bio_document(row)
    assert doc1.content_hash == doc2.content_hash
    assert "aditya@example.com" not in doc1.text
    assert "+91-98765-43210" not in doc1.text
    assert "[EMAIL_REDACTED]" in doc1.text
    assert "[PHONE_REDACTED]" in doc1.text


def test_chunkers_limits_determinism_and_headers():
    doc = SourceDocument(
        doc_id="publication:pub-1",
        entity_type="publication",
        entity_id="pub-1",
        source_type="publication",
        text=(
            "Low-cost defluoridation in rural handpumps. "
            + " ".join(["Activated alumina removes fluoride effectively in community filters."] * 15)
        ),
        metadata={"profile_id": "p1", "profile_type": "researcher", "title": "Fluoride Filters", "year": 2024},
    )
    for cname in ("fixed_tokens", "sentence_window", "structure_aware", "whole_document"):
        c = get_chunker(cname)
        chunks1 = c.chunk(doc)
        chunks2 = c.chunk(doc)
        assert len(chunks1) >= 1
        assert [x.text for x in chunks1] == [x.text for x in chunks2]
        assert all(0 < x.token_count <= 512 for x in chunks1)


def test_embedding_prefixes_norm_and_cache(tmp_path):
    spec_bge = get_model_spec("BAAI/bge-small-en-v1.5")
    assert spec_bge.query_prefix.startswith("Represent this sentence")
    assert spec_bge.passage_prefix == ""

    spec_e5 = get_model_spec("intfloat/multilingual-e5-small")
    assert spec_e5.query_prefix == "query: "
    assert spec_e5.passage_prefix == "passage: "

    emb = EmbeddingService(cache_dir=str(tmp_path))
    qv = emb.embed_query("fluoride filtration")
    assert abs(float(np.linalg.norm(qv)) - 1.0) < 1e-3
    pvecs = emb.embed_passages(["fluoride filtration in village wells"])
    assert pvecs.shape == (1, 384)
    # Second call hits SQLite cache
    pvecs2 = emb.embed_passages(["fluoride filtration in village wells"])
    assert np.allclose(pvecs, pvecs2)


def _run_vectorstore_contract(store: VectorStore):
    rng = np.random.default_rng(7)
    v1 = rng.standard_normal(384).astype(np.float32)
    v1 /= np.linalg.norm(v1)
    v2 = rng.standard_normal(384).astype(np.float32)
    v2 /= np.linalg.norm(v2)

    items = [
        VectorItem(chunk_id="c1", faiss_id=1, vector=v1, metadata={"doc_id": "d1", "profile_id": "p1", "domain": "clean-water-sanitation", "availability": "open"}),
        VectorItem(chunk_id="c2", faiss_id=2, vector=v2, metadata={"doc_id": "d2", "profile_id": "p2", "domain": "renewable-energy", "availability": "closed"}),
    ]
    store.rebuild(items)
    assert store.count() == 2

    res = store.search(v1, k=5, flt={"availability": ["open"]})
    assert [h.chunk_id for h in res.hits] == ["c1"]
    assert res.under_filled is True

    deleted = store.delete(doc_id="d1")
    assert deleted >= 1
    assert store.count() == 1


def test_vectorstore_contract_faiss_and_chroma(tmp_path):
    faiss_store = FaissStore(index_dir=tmp_path / "faiss", collection="test_col")
    _run_vectorstore_contract(faiss_store)

    # Save & reload + staleness check
    faiss_store.save()
    reloaded = FaissStore(index_dir=tmp_path / "faiss", collection="test_col")
    assert reloaded.load() is True
    assert reloaded.count() == 1

    stale_store = FaissStore(
        index_dir=tmp_path / "faiss",
        collection="test_col",
        embedding_model="different-model",
    )
    assert stale_store.load() is False
    assert stale_store.stale is True

    chroma_store = ChromaStore(index_dir=None, collection="test_col_chroma")
    _run_vectorstore_contract(chroma_store)


def test_bm25_rrf_aggregation_and_metrics():
    bm = BM25Index(index_dir="/tmp/nexus_bm25_test", collection="test")
    bm.rebuild([
        ("c1", "fluoride filtration village handpump water", {"profile_id": "p1", "profile_type": "researcher"}),
        ("c2", "solar mini grid battery storage", {"profile_id": "p2", "profile_type": "expert"}),
        ("c3", "urban stormwater drainage flood mapping", {"profile_id": "p3", "profile_type": "researcher"}),
    ])
    hits = bm.search("the fluoride handpump", k=5)
    assert len(hits) == 1
    assert hits[0].chunk_id == "c1"
    assert "fluoride" in hits[0].matched_terms

    fused = rrf_fuse(
        [
            [("c1", 0.9, {"profile_id": "p1", "profile_type": "researcher"}, []), ("c2", 0.8, {"profile_id": "p2", "profile_type": "expert"}, [])],
            [("c2", 4.0, {"profile_id": "p2", "profile_type": "expert"}, ["solar"]), ("c1", 2.0, {"profile_id": "p1", "profile_type": "researcher"}, ["water"])],
        ],
        k=60,
        is_semantic=[True, False],
    )
    assert len(fused) == 2
    profs = aggregate_profiles(fused, min_chunks=2, sim_floor=0.45)
    assert all(p.low_evidence for p in profs)

    m = compute_metrics(["p1", "p2", "p3"], {"p1": 2, "p3": 1})
    assert m["recall_5"] == 1.0
    assert m["mrr"] == 1.0
