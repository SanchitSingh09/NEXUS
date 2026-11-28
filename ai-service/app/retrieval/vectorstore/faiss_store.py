import hashlib
import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import faiss
import numpy as np

from app.retrieval.vectorstore.base import (
    VectorHit,
    VectorItem,
    VectorSearchResult,
    VectorStore,
    matches_metadata_filter,
)


class FaissStore(VectorStore):
    def __init__(
        self,
        index_dir: str | Path,
        collection: str = "profiles",
        dim: int = 384,
        embedding_model: str = "BAAI/bge-small-en-v1.5",
        chunker_name: str = "structure_aware",
        chunker_version: str = "1.0",
    ) -> None:
        self.index_dir = Path(index_dir) / collection
        self.index_dir.mkdir(parents=True, exist_ok=True)
        self.collection = collection
        self.dim = dim
        self.embedding_model = embedding_model
        self.chunker_name = chunker_name
        self.chunker_version = chunker_version
        self.version = 1
        self.built_at: str | None = None
        self.stale: bool = False

        self._lock = threading.Lock()
        self._index: faiss.IndexIDMap2 = faiss.IndexIDMap2(faiss.IndexFlatIP(self.dim))
        self._fid_to_chunk: dict[int, str] = {}
        self._chunk_to_fid: dict[str, int] = {}
        self._meta_by_chunk: dict[str, dict[str, Any]] = {}

    def _new_base_index(self) -> faiss.IndexIDMap2:
        return faiss.IndexIDMap2(faiss.IndexFlatIP(self.dim))

    def add(self, items: list[VectorItem]) -> None:
        if not items:
            return
        vecs = np.vstack([it.vector for it in items]).astype(np.float32)
        fids = np.array([it.faiss_id for it in items], dtype=np.int64)

        with self._lock:
            # Remove existing fids if overwriting
            existing_fids = [it.faiss_id for it in items if it.faiss_id in self._fid_to_chunk]
            if existing_fids:
                self._index.remove_ids(faiss.IDSelectorBatch(np.array(existing_fids, dtype=np.int64)))
            self._index.add_with_ids(vecs, fids)
            for it in items:
                self._fid_to_chunk[it.faiss_id] = it.chunk_id
                self._chunk_to_fid[it.chunk_id] = it.faiss_id
                self._meta_by_chunk[it.chunk_id] = it.metadata
            self.stale = False

    def delete(self, chunk_ids: list[str] | None = None, doc_id: str | None = None) -> int:
        with self._lock:
            target_cids: list[str] = []
            if chunk_ids:
                target_cids.extend(c for c in chunk_ids if c in self._chunk_to_fid)
            if doc_id:
                for cid, meta in self._meta_by_chunk.items():
                    if meta.get("doc_id") == doc_id and cid not in target_cids:
                        target_cids.append(cid)
            if not target_cids:
                return 0
            fids = np.array([self._chunk_to_fid[c] for c in target_cids], dtype=np.int64)
            self._index.remove_ids(faiss.IDSelectorBatch(fids))
            for cid in target_cids:
                fid = self._chunk_to_fid.pop(cid, None)
                if fid is not None:
                    self._fid_to_chunk.pop(fid, None)
                self._meta_by_chunk.pop(cid, None)
            return len(target_cids)

    def rebuild(self, items: list[VectorItem]) -> None:
        new_idx = self._new_base_index()
        new_f2c: dict[int, str] = {}
        new_c2f: dict[str, int] = {}
        new_meta: dict[str, dict[str, Any]] = {}

        if items:
            vecs = np.vstack([it.vector for it in items]).astype(np.float32)
            fids = np.array([it.faiss_id for it in items], dtype=np.int64)
            new_idx.add_with_ids(vecs, fids)
            for it in items:
                new_f2c[it.faiss_id] = it.chunk_id
                new_c2f[it.chunk_id] = it.faiss_id
                new_meta[it.chunk_id] = it.metadata

        with self._lock:
            self._index = new_idx
            self._fid_to_chunk = new_f2c
            self._chunk_to_fid = new_c2f
            self._meta_by_chunk = new_meta
            self.version += 1
            self.built_at = datetime.now(timezone.utc).isoformat()
            self.stale = False

    def count(self) -> int:
        return int(self._index.ntotal)

    def search(
        self,
        query_vector: np.ndarray,
        k: int = 10,
        flt: dict[str, Any] | None = None,
    ) -> VectorSearchResult:
        idx_snapshot = self._index
        f2c = self._fid_to_chunk
        meta_map = self._meta_by_chunk
        total = int(idx_snapshot.ntotal)
        if total == 0:
            return VectorSearchResult(hits=[], under_filled=True, total_candidates=0)

        q = np.asarray(query_vector, dtype=np.float32).reshape(1, self.dim)

        # Choose pre-filter (IDSelectorBatch) when filter is selective (<25% of index)
        if flt:
            allowed_fids = [
                fid
                for fid, cid in f2c.items()
                if matches_metadata_filter(meta_map.get(cid, {}), flt)
            ]
            if not allowed_fids:
                return VectorSearchResult(hits=[], under_filled=True, total_candidates=0)
            if len(allowed_fids) / total < 0.25:
                sel = faiss.IDSelectorBatch(np.array(allowed_fids, dtype=np.int64))
                params = faiss.SearchParameters(sel=sel)  # type: ignore[call-arg]
                top_k = min(k, len(allowed_fids))
                scores, ids = idx_snapshot.search(q, top_k, params=params)
                pre_hits = [
                    VectorHit(chunk_id=f2c[int(fid)], score=float(sc), metadata=meta_map.get(f2c[int(fid)], {}))
                    for sc, fid in zip(scores[0], ids[0])
                    if int(fid) != -1 and int(fid) in f2c
                ]
                return VectorSearchResult(hits=pre_hits, under_filled=len(pre_hits) < k, total_candidates=len(allowed_fids))

        # Over-fetch + post-filter
        overfetch = min(total, k * 8) if flt else min(total, k)
        hits: list[VectorHit] = []
        while True:
            scores, ids = idx_snapshot.search(q, overfetch)
            hits = []
            for sc, fid in zip(scores[0], ids[0]):
                if int(fid) == -1 or int(fid) not in f2c:
                    continue
                cid = f2c[int(fid)]
                meta = meta_map.get(cid, {})
                if matches_metadata_filter(meta, flt):
                    hits.append(VectorHit(chunk_id=cid, score=float(sc), metadata=meta))
                    if len(hits) >= k:
                        break
            if len(hits) >= k or overfetch >= total or overfetch >= k * 32:
                break
            overfetch = min(total, overfetch * 2)

        return VectorSearchResult(hits=hits, under_filled=len(hits) < k, total_candidates=total)

    def save(self) -> None:
        with self._lock:
            faiss_file = self.index_dir / f"index_v{self.version}.faiss"
            faiss.write_index(self._index, str(faiss_file))
            sidecar_file = self.index_dir / f"meta_v{self.version}.json"
            sidecar_file.write_text(
                json.dumps(
                    {
                        "fid_to_chunk": {str(k): v for k, v in self._fid_to_chunk.items()},
                        "meta_by_chunk": self._meta_by_chunk,
                    }
                ),
                encoding="utf-8",
            )
            checksum = hashlib.sha256(faiss_file.read_bytes()).hexdigest()[:16]
            manifest = {
                "version": self.version,
                "faiss_file": faiss_file.name,
                "sidecar_file": sidecar_file.name,
                "embedding_model": self.embedding_model,
                "dimension": self.dim,
                "chunker_name": self.chunker_name,
                "chunker_version": self.chunker_version,
                "count": int(self._index.ntotal),
                "checksum": checksum,
                "built_at": self.built_at or datetime.now(timezone.utc).isoformat(),
            }
            (self.index_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    def load(self) -> bool:
        manifest_path = self.index_dir / "manifest.json"
        if not manifest_path.exists():
            return False
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if (
            manifest.get("embedding_model") != self.embedding_model
            or manifest.get("chunker_name") != self.chunker_name
            or manifest.get("chunker_version") != self.chunker_version
            or manifest.get("dimension") != self.dim
        ):
            self.stale = True
            return False

        faiss_file = self.index_dir / manifest["faiss_file"]
        sidecar_file = self.index_dir / manifest["sidecar_file"]
        if not faiss_file.exists() or not sidecar_file.exists():
            return False

        idx = faiss.read_index(str(faiss_file))
        sidecar = json.loads(sidecar_file.read_text(encoding="utf-8"))
        f2c = {int(k): v for k, v in sidecar["fid_to_chunk"].items()}
        c2f = {v: k for k, v in f2c.items()}

        with self._lock:
            self._index = idx  # type: ignore[assignment]
            self._fid_to_chunk = f2c
            self._chunk_to_fid = c2f
            self._meta_by_chunk = sidecar["meta_by_chunk"]
            self.version = int(manifest["version"])
            self.built_at = manifest.get("built_at")
            self.stale = False
        return True

    def info(self) -> dict[str, Any]:
        return {
            "backend": "faiss",
            "collection": self.collection,
            "dim": self.dim,
            "metric": "cosine (IndexFlatIP on L2-normalised vectors)",
            "count": self.count(),
            "index_type": "IndexIDMap2(IndexFlatIP)",
            "version": self.version,
            "built_at": self.built_at,
            "embedding_model": self.embedding_model,
            "chunker": f"{self.chunker_name}:{self.chunker_version}",
            "stale": self.stale,
        }
