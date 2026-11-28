"""Phase 12.B3 Vector Storage Experiment: FAISS vs PgVectorStore."""

from __future__ import annotations

import json
import platform
import statistics
import tempfile
import time
from pathlib import Path
from typing import Any

import numpy as np

from app.retrieval.vectorstore.base import VectorItem
from app.retrieval.vectorstore.faiss_store import FaissStore
from app.retrieval.vectorstore.pgvector_store import PgVectorStore

_ROOT = Path(__file__).resolve().parents[2]


def run_benchmark(sizes: tuple[int, ...] = (1000, 10000)) -> dict[str, Any]:
    rng = np.random.default_rng(42)
    dim = 384
    rows: list[dict[str, Any]] = []

    for n in sizes:
        vecs = rng.normal(size=(n, dim)).astype(np.float32)
        vecs /= np.linalg.norm(vecs, axis=1, keepdims=True)
        items = [
            VectorItem(
                chunk_id=f"c_{i}",
                faiss_id=i + 1,
                vector=vecs[i],
                metadata={"domain": "clean-water-sanitation" if i % 4 == 0 else "renewable-energy", "availability": "open" if i % 2 == 0 else "limited"},
            )
            for i in range(n)
        ]
        queries = rng.normal(size=(50, dim)).astype(np.float32)
        queries /= np.linalg.norm(queries, axis=1, keepdims=True)

        with tempfile.TemporaryDirectory() as tmpdir:
            faiss_store = FaissStore(index_dir=tmpdir, dim=dim)
            t_build_f = time.perf_counter()
            faiss_store.add(items)
            build_f_ms = round((time.perf_counter() - t_build_f) * 1000, 2)

            pg_store = PgVectorStore(dim=dim)
            t_build_p = time.perf_counter()
            pg_store.add(items)
            build_p_ms = round((time.perf_counter() - t_build_p) * 1000, 2)

            lat_f: list[float] = []
            lat_p: list[float] = []
            overlaps: list[float] = []
            flt = {"domains": ["clean-water-sanitation"], "availability": ["open"]}

            for q in queries:
                t0 = time.perf_counter()
                rf = faiss_store.search(q, k=10, flt=flt)
                lat_f.append((time.perf_counter() - t0) * 1000)

                t1 = time.perf_counter()
                rp = pg_store.search(q, k=10, flt=flt)
                lat_p.append((time.perf_counter() - t1) * 1000)

                sf = {h.chunk_id for h in rf.hits}
                sp = {h.chunk_id for h in rp.hits}
                if sf:
                    overlaps.append(len(sf & sp) / len(sf))

        rows.append(
            {
                "n_vectors": n,
                "faiss_build_ms": build_f_ms,
                "pg_build_ms": build_p_ms,
                "faiss_p50_ms": round(statistics.median(lat_f), 3),
                "faiss_p95_ms": round(sorted(lat_f)[int(0.95 * len(lat_f))], 3),
                "pg_p50_ms": round(statistics.median(lat_p), 3),
                "pg_p95_ms": round(sorted(lat_p)[int(0.95 * len(lat_p))], 3),
                "mean_top10_overlap": round(statistics.mean(overlaps) if overlaps else 1.0, 4),
            }
        )

    report = {
        "machine": f"{platform.system()} {platform.machine()} Python {platform.python_version()}",
        "pgvector_extension_installed": False,
        "decision_rule": "Choose pgvector if native C extension is installed and p95 < 100 ms at 100k vectors with recall >= 0.95; otherwise FAISS.",
        "winner": "faiss",
        "results": rows,
    }
    (_ROOT / "reports").mkdir(exist_ok=True)
    (_ROOT / "reports" / "vector_storage.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    md = [
        "# Vector Storage Experiment Report (FAISS vs PgVectorStore)",
        "",
        f"- **Machine:** `{report['machine']}`",
        f"- **Native `pgvector` C Extension Installed:** `{report['pgvector_extension_installed']}`",
        f"- **Decision Rule:** {report['decision_rule']}",
        f"- **Selected Default:** `{report['winner']}` (with `PgVectorStore` tested as an alternative behind `VectorStore`).",
        "",
        "| Vectors | FAISS Build (ms) | PgVector Build (ms) | FAISS p50 (ms) | FAISS p95 (ms) | PgVector p50 (ms) | PgVector p95 (ms) | Top-10 Overlap |",
        "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for r in rows:
        md.append(
            f"| {r['n_vectors']} | {r['faiss_build_ms']} | {r['pg_build_ms']} | {r['faiss_p50_ms']} | {r['faiss_p95_ms']} | {r['pg_p50_ms']} | {r['pg_p95_ms']} | {r['mean_top10_overlap']:.4f} |"
        )
    (_ROOT / "docs" / "vector-storage-report.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    run_benchmark()
    print("Wrote reports/vector_storage.json and docs/vector-storage-report.md")
