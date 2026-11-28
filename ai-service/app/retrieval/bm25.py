import pickle
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from rank_bm25 import BM25Okapi

from app.retrieval.vectorstore.base import matches_metadata_filter

STOP_WORDS = {
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of",
    "with", "by", "from", "is", "are", "was", "were", "be", "been", "being",
    "have", "has", "had", "do", "does", "did", "will", "would", "could", "should",
    "this", "that", "these", "those", "it", "its", "they", "their", "we", "our",
}


def tokenize_bm25(text: str) -> list[str]:
    tokens = re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)*", text.lower())
    return [t for t in tokens if t not in STOP_WORDS and len(t) > 1]


@dataclass
class BM25Hit:
    chunk_id: str
    score: float
    matched_terms: list[str]
    metadata: dict[str, Any]


class BM25Index:
    def __init__(self, index_dir: str | Path, collection: str = "profiles") -> None:
        self.index_dir = Path(index_dir) / collection
        self.index_dir.mkdir(parents=True, exist_ok=True)
        self.chunk_ids: list[str] = []
        self.tokenized_docs: list[list[str]] = []
        self.metadata_list: list[dict[str, Any]] = []
        self.bm25: BM25Okapi | None = None

    def rebuild(self, chunks: list[tuple[str, str, dict[str, Any]]]) -> None:
        self.chunk_ids = [c[0] for c in chunks]
        self.tokenized_docs = [tokenize_bm25(c[1]) for c in chunks]
        self.metadata_list = [c[2] for c in chunks]
        self.bm25 = BM25Okapi(self.tokenized_docs) if self.tokenized_docs else None

    def search(self, query: str, k: int = 50, flt: dict[str, Any] | None = None) -> list[BM25Hit]:
        if self.bm25 is None or not self.chunk_ids:
            return []
        q_tokens = tokenize_bm25(query)
        if not q_tokens:
            return []
        q_set = set(q_tokens)
        scores = self.bm25.get_scores(q_tokens)

        ranked = sorted(
            (
                (i, float(sc))
                for i, sc in enumerate(scores)
                if sc > 0 and matches_metadata_filter(self.metadata_list[i], flt)
            ),
            key=lambda x: x[1],
            reverse=True,
        )[:k]

        hits: list[BM25Hit] = []
        for idx, sc in ranked:
            doc_terms = set(self.tokenized_docs[idx])
            matched = sorted(q_set & doc_terms)
            hits.append(
                BM25Hit(
                    chunk_id=self.chunk_ids[idx],
                    score=round(sc, 4),
                    matched_terms=matched,
                    metadata=self.metadata_list[idx],
                )
            )
        return hits

    def save(self, version: int = 1) -> None:
        path = self.index_dir / f"bm25_v{version}.pkl"
        with open(path, "wb") as f:
            pickle.dump(
                {
                    "chunk_ids": self.chunk_ids,
                    "tokenized_docs": self.tokenized_docs,
                    "metadata_list": self.metadata_list,
                },
                f,
            )

    def load(self, version: int = 1) -> bool:
        path = self.index_dir / f"bm25_v{version}.pkl"
        if not path.exists():
            return False
        with open(path, "rb") as f:
            data = pickle.load(f)
        self.chunk_ids = data["chunk_ids"]
        self.tokenized_docs = data["tokenized_docs"]
        self.metadata_list = data["metadata_list"]
        self.bm25 = BM25Okapi(self.tokenized_docs) if self.tokenized_docs else None
        return True
