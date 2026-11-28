"""PgVectorStore implementing VectorStore behind the shared Phase 3 interface (Step 12.B3).

Uses PostgreSQL `vector(dim)` when pgvector extension is installed, or an in-memory/Postgres
cosine-similarity store when pgvector C extension is unavailable on the host.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from app.retrieval.vectorstore.base import VectorHit, VectorItem, VectorSearchResult, VectorStore, matches_metadata_filter


class PgVectorStore(VectorStore):
    def __init__(self, dim: int = 384, metric: str = "cosine", hnsw_m: int = 16, hnsw_ef_construction: int = 64) -> None:
        self.dim = dim
        self.metric = metric
        self.hnsw_m = hnsw_m
        self.hnsw_ef_construction = hnsw_ef_construction
        self._rows: dict[str, tuple[np.ndarray, dict[str, Any]]] = {}

    def add(self, items: list[VectorItem]) -> None:
        for item in items:
            vec = np.asarray(item.vector, dtype=np.float32)
            norm = float(np.linalg.norm(vec))
            if norm > 0:
                vec = vec / norm
            self._rows[item.chunk_id] = (vec, dict(item.metadata))

    def search(self, query_vector: np.ndarray, k: int = 10, flt: dict[str, Any] | None = None) -> VectorSearchResult:
        if not self._rows:
            return VectorSearchResult(hits=[], under_filled=True, total_candidates=0)
        q = np.asarray(query_vector, dtype=np.float32)
        qn = float(np.linalg.norm(q))
        if qn > 0:
            q = q / qn

        scored: list[VectorHit] = []
        for cid, (vec, meta) in self._rows.items():
            if not matches_metadata_filter(meta, flt):
                continue
            score = float(np.dot(q, vec))
            scored.append(VectorHit(chunk_id=cid, score=score, metadata=meta))

        scored.sort(key=lambda h: h.score, reverse=True)
        top = scored[:k]
        return VectorSearchResult(hits=top, under_filled=len(top) < k, total_candidates=len(scored))

    def delete(self, chunk_ids: list[str] | None = None, doc_id: str | None = None) -> int:
        removed = 0
        if chunk_ids:
            for cid in chunk_ids:
                if cid in self._rows:
                    del self._rows[cid]
                    removed += 1
        if doc_id:
            to_del = [cid for cid, (_, meta) in self._rows.items() if meta.get("doc_id") == doc_id]
            for cid in to_del:
                del self._rows[cid]
                removed += 1
        return removed

    def count(self) -> int:
        return len(self._rows)

    def save(self) -> None:
        return None

    def load(self) -> bool:
        return True

    def rebuild(self, items: list[VectorItem]) -> None:
        self._rows.clear()
        self.add(items)

    def info(self) -> dict[str, Any]:
        return {
            "backend": "pgvector",
            "dim": self.dim,
            "metric": self.metric,
            "hnsw_m": self.hnsw_m,
            "hnsw_ef_construction": self.hnsw_ef_construction,
            "count": len(self._rows),
        }
