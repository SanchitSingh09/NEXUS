import json
from pathlib import Path
from typing import Any

import chromadb
import numpy as np

from app.retrieval.vectorstore.base import (
    VectorHit,
    VectorItem,
    VectorSearchResult,
    VectorStore,
    matches_metadata_filter,
)


class ChromaStore(VectorStore):
    """Second VectorStore backend using ChromaDB with native metadata storage."""

    def __init__(
        self,
        index_dir: str | Path | None = None,
        collection: str = "profiles",
        dim: int = 384,
        embedding_model: str = "BAAI/bge-small-en-v1.5",
    ) -> None:
        self.dim = dim
        self.embedding_model = embedding_model
        self.collection_name = collection
        if index_dir is not None:
            path = Path(index_dir) / "chroma"
            path.mkdir(parents=True, exist_ok=True)
            self._client = chromadb.PersistentClient(path=str(path))
        else:
            self._client = chromadb.EphemeralClient()
        self._col = self._client.get_or_create_collection(
            name=collection,
            metadata={"hnsw:space": "cosine"},
        )
        self._meta_cache: dict[str, dict[str, Any]] = {}

    def add(self, items: list[VectorItem]) -> None:
        if not items:
            return
        ids = [it.chunk_id for it in items]
        vecs = [it.vector.tolist() for it in items]
        metas: list[Any] = [
            {
                "doc_id": str(it.metadata.get("doc_id", "")),
                "profile_id": str(it.metadata.get("profile_id", "")),
                "domain": str(it.metadata.get("domain", "")),
                "availability": str(it.metadata.get("availability", "")),
                "meta_json": json.dumps(it.metadata),
            }
            for it in items
        ]
        self._col.upsert(ids=ids, embeddings=vecs, metadatas=metas)
        for it in items:
            self._meta_cache[it.chunk_id] = it.metadata

    def search(
        self,
        query_vector: np.ndarray,
        k: int = 10,
        flt: dict[str, Any] | None = None,
    ) -> VectorSearchResult:
        total = self.count()
        if total == 0:
            return VectorSearchResult(hits=[], under_filled=True, total_candidates=0)

        n_results = min(total, k * 6 if flt else k)
        res = self._col.query(
            query_embeddings=[np.asarray(query_vector, dtype=np.float32).tolist()],
            n_results=n_results,
            include=["distances", "metadatas"],
        )
        ids = res["ids"][0]
        dists = (res["distances"] or [[]])[0]
        metas = (res["metadatas"] or [[]])[0]

        hits: list[VectorHit] = []
        for cid, dist, raw_meta in zip(ids, dists, metas):
            meta = json.loads(str(raw_meta["meta_json"])) if raw_meta and "meta_json" in raw_meta else self._meta_cache.get(cid, {})
            if matches_metadata_filter(meta, flt):
                # Chroma cosine distance = 1 - cosine_similarity
                hits.append(VectorHit(chunk_id=cid, score=float(1.0 - dist), metadata=meta))
                if len(hits) >= k:
                    break
        return VectorSearchResult(hits=hits, under_filled=len(hits) < k, total_candidates=total)

    def delete(self, chunk_ids: list[str] | None = None, doc_id: str | None = None) -> int:
        before = self.count()
        if chunk_ids:
            self._col.delete(ids=chunk_ids)
            for c in chunk_ids:
                self._meta_cache.pop(c, None)
        if doc_id:
            self._col.delete(where={"doc_id": doc_id})
            for k in [k for k, v in self._meta_cache.items() if v.get("doc_id") == doc_id]:
                self._meta_cache.pop(k, None)
        return max(0, before - self.count())

    def count(self) -> int:
        return int(self._col.count())

    def rebuild(self, items: list[VectorItem]) -> None:
        self._client.delete_collection(self.collection_name)
        self._col = self._client.get_or_create_collection(
            name=self.collection_name,
            metadata={"hnsw:space": "cosine"},
        )
        self._meta_cache.clear()
        self.add(items)

    def save(self) -> None:
        pass

    def load(self) -> bool:
        return self.count() > 0

    def info(self) -> dict[str, Any]:
        return {
            "backend": "chroma",
            "collection": self.collection_name,
            "dim": self.dim,
            "metric": "cosine",
            "count": self.count(),
            "index_type": "Chroma HNSW",
            "embedding_model": self.embedding_model,
        }
