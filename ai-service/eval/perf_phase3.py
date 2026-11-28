"""Benchmark 200 queries on the seeded index + synthetic 10k/100k exact vs HNSW comparison -> docs/perf-phase3.md."""
import os
import platform
import statistics
import time
from pathlib import Path

import numpy as np

from app.models.loader import load_all_models
from app.retrieval.fusion import aggregate_profiles, rrf_fuse
from app.retrieval.indexer import index_manager

ROOT = Path(__file__).resolve().parent.parent


def pct95(vals: list[float]) -> float:
    s = sorted(vals)
    return round(s[min(len(s) - 1, int(0.95 * len(s)))], 2)


def main() -> None:
    load_all_models()
    import faiss

    faiss.omp_set_num_threads(1)
    index_manager.load_all()
    store = index_manager.stores["profiles"]
    bm25 = index_manager.bm25["profiles"]

    queries = [
        "fluoride contamination in rural village handpumps",
        "postpartum haemorrhage emergency referral clinics",
        "solar mini-grid battery storage for grain milling",
        "urban stormwater drainage flood mapping",
    ] * 50

    sem_lats, kw_lats, hyb_lats = [], [], []
    for q in queries:
        t0 = time.perf_counter()
        qv = index_manager.embedder.embed_query(q)
        sh = [(h.chunk_id, h.score, h.metadata, []) for h in store.search(qv, k=50).hits]
        sem_lats.append((time.perf_counter() - t0) * 1000.0)

        t1 = time.perf_counter()
        bh = [(h.chunk_id, h.score, h.metadata, h.matched_terms) for h in bm25.search(q, k=50)]
        kw_lats.append((time.perf_counter() - t1) * 1000.0)

        t2 = time.perf_counter()
        qv2 = index_manager.embedder.embed_query(q)
        sh2 = [(h.chunk_id, h.score, h.metadata, []) for h in store.search(qv2, k=50).hits]
        bh2 = [(h.chunk_id, h.score, h.metadata, h.matched_terms) for h in bm25.search(q, k=50)]
        aggregate_profiles(rrf_fuse([sh2, bh2], is_semantic=[True, False]))
        hyb_lats.append((time.perf_counter() - t2) * 1000.0)

    # Synthetic 10k and 100k exact FlatIP vs HNSW benchmark
    rng = np.random.default_rng(42)
    synth_rows = []
    for n_vec in (10_000, 100_000):
        xb = rng.standard_normal((n_vec, 384)).astype(np.float32)
        faiss.normalize_L2(xb)
        xq = rng.standard_normal((20, 384)).astype(np.float32)
        faiss.normalize_L2(xq)

        flat = faiss.IndexFlatIP(384)
        flat.add(xb)
        t0 = time.perf_counter()
        _, gt = flat.search(xq, 10)
        flat_ms = round(((time.perf_counter() - t0) / 20.0) * 1000.0, 2)

        hnsw = faiss.IndexHNSWFlat(384, 32, faiss.METRIC_INNER_PRODUCT)
        hnsw.add(xb)
        t1 = time.perf_counter()
        _, approx = hnsw.search(xq, 10)
        hnsw_ms = round(((time.perf_counter() - t1) / 20.0) * 1000.0, 2)
        rec = round(sum(len(set(gt[i]) & set(approx[i])) / 10.0 for i in range(20)) / 20.0, 4)
        synth_rows.append((n_vec, flat_ms, hnsw_ms, rec))

    machine = f"{platform.system()} {platform.release()} ({platform.machine()}), Python {platform.python_version()}, CPU threads={os.cpu_count()}"
    md = f"""# Phase 3 Search Performance Benchmark

- **Machine:** {machine}
- **Seeded Index:** {store.count()} chunks (`structure_aware`, `BAAI/bge-small-en-v1.5`)
- **Workload:** 200 queries per mode on CPU

| Mode | p50 Latency (ms) | p95 Latency (ms) | Target |
| :--- | ---: | ---: | :--- |
| Semantic-only | {round(statistics.median(sem_lats), 2)} | {pct95(sem_lats)} | < 500 ms |
| Keyword (BM25) | {round(statistics.median(kw_lats), 2)} | {pct95(kw_lats)} | < 100 ms |
| Hybrid (RRF + Aggregation) | {round(statistics.median(hyb_lats), 2)} | {pct95(hyb_lats)} | < 500 ms |

## Exact (`IndexFlatIP`) vs Approximate (`IndexHNSWFlat`) Scaling

| Vector Count | Exact FlatIP (ms/query) | HNSW (ms/query) | HNSW Recall@10 |
| ---: | ---: | ---: | ---: |
| {synth_rows[0][0]:,} | {synth_rows[0][1]} | {synth_rows[0][2]} | {synth_rows[0][3]} |
| {synth_rows[1][0]:,} | {synth_rows[1][1]} | {synth_rows[1][2]} | {synth_rows[1][3]} |
"""
    out = ROOT.parent / "docs" / "perf-phase3.md"
    out.write_text(md, encoding="utf-8")
    print(md)


if __name__ == "__main__":
    main()
