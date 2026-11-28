import hashlib
import sqlite3
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence

import numpy as np
import torch

from app.config import get_settings
from app.core.logging import get_logger
from app.models.loader import load_all_models
from app.models.registry import registry

logger = get_logger("embeddings.service")


@dataclass(frozen=True)
class EmbeddingModelSpec:
    model_name: str
    dimension: int
    max_seq_length: int
    query_prefix: str
    passage_prefix: str
    revision: str = "v1"


MODEL_SPECS: dict[str, EmbeddingModelSpec] = {
    "BAAI/bge-small-en-v1.5": EmbeddingModelSpec(
        model_name="BAAI/bge-small-en-v1.5",
        dimension=384,
        max_seq_length=512,
        query_prefix="Represent this sentence for searching relevant passages: ",
        passage_prefix="",
        revision="v1.5",
    ),
    "intfloat/multilingual-e5-small": EmbeddingModelSpec(
        model_name="intfloat/multilingual-e5-small",
        dimension=384,
        max_seq_length=512,
        query_prefix="query: ",
        passage_prefix="passage: ",
        revision="v1",
    ),
    "sentence-transformers/all-MiniLM-L6-v2": EmbeddingModelSpec(
        model_name="sentence-transformers/all-MiniLM-L6-v2",
        dimension=384,
        max_seq_length=256,
        query_prefix="",
        passage_prefix="",
        revision="v2",
    ),
}


def get_model_spec(model_name: str | None = None) -> EmbeddingModelSpec:
    name = model_name or get_settings().EMBEDDING_MODEL_NAME
    if name in MODEL_SPECS:
        return MODEL_SPECS[name]
    return EmbeddingModelSpec(
        model_name=name,
        dimension=384,
        max_seq_length=512,
        query_prefix="Represent this sentence for searching relevant passages: " if "bge" in name.lower() else "",
        passage_prefix="",
    )


class EmbeddingService:
    def __init__(self, cache_dir: str | None = None) -> None:
        settings = get_settings()
        self.cache_dir = Path(cache_dir or settings.EMBEDDING_CACHE_DIR)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self._db_path = self.cache_dir / "embeddings.sqlite"
        self._init_cache_db()

    def _init_cache_db(self) -> None:
        with sqlite3.connect(self._db_path) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS emb_cache (
                    text_hash TEXT NOT NULL,
                    model_name TEXT NOT NULL,
                    model_rev TEXT NOT NULL,
                    vector BLOB NOT NULL,
                    PRIMARY KEY (text_hash, model_name, model_rev)
                )
                """
            )

    def _ensure_model(self):
        if not registry.loaded:
            load_all_models()
        return registry.embedding_model

    def embed_query(self, query: str) -> np.ndarray:
        spec = get_model_spec()
        prefixed = f"{spec.query_prefix}{query.strip()}"
        vec = self._encode_uncached([prefixed], spec)[0]
        return vec

    def embed_passages(self, texts: Sequence[str], batch_size: int | None = None) -> np.ndarray:
        if not texts:
            spec = get_model_spec()
            return np.zeros((0, spec.dimension), dtype=np.float32)

        spec = get_model_spec()
        prefixed = [f"{spec.passage_prefix}{t}" for t in texts]
        hashes = [hashlib.sha256(t.encode("utf-8")).hexdigest() for t in prefixed]

        cached_vecs: dict[int, np.ndarray] = {}
        missing_indices: list[int] = []

        with sqlite3.connect(self._db_path) as conn:
            for idx, h in enumerate(hashes):
                row = conn.execute(
                    "SELECT vector FROM emb_cache WHERE text_hash=? AND model_name=? AND model_rev=?",
                    (h, spec.model_name, spec.revision),
                ).fetchone()
                if row is not None:
                    cached_vecs[idx] = np.frombuffer(row[0], dtype=np.float32).copy()
                else:
                    missing_indices.append(idx)

        hit_rate = round((len(texts) - len(missing_indices)) / len(texts), 3)
        logger.info("embedding_cache_lookup", total=len(texts), hits=len(texts) - len(missing_indices), hit_rate=hit_rate)

        if missing_indices:
            # Sort missing texts by length to reduce padding overhead
            missing_sorted = sorted(missing_indices, key=lambda i: len(prefixed[i]))
            missing_texts = [prefixed[i] for i in missing_sorted]
            computed = self._encode_uncached(missing_texts, spec, batch_size=batch_size)

            with sqlite3.connect(self._db_path) as conn:
                for pos, orig_idx in enumerate(missing_sorted):
                    vec = computed[pos]
                    cached_vecs[orig_idx] = vec
                    conn.execute(
                        "INSERT OR REPLACE INTO emb_cache (text_hash, model_name, model_rev, vector) VALUES (?, ?, ?, ?)",
                        (hashes[orig_idx], spec.model_name, spec.revision, vec.tobytes()),
                    )

        out = np.vstack([cached_vecs[i] for i in range(len(texts))]).astype(np.float32)
        return out

    def _encode_uncached(
        self, texts: list[str], spec: EmbeddingModelSpec, batch_size: int | None = None
    ) -> np.ndarray:
        settings = get_settings()
        model = self._ensure_model()
        torch.set_num_threads(settings.TORCH_NUM_THREADS)
        bs = batch_size or settings.EMBEDDING_BATCH_SIZE

        with torch.inference_mode():
            vecs = model.encode(
                texts,
                batch_size=bs,
                normalize_embeddings=True,
                convert_to_numpy=True,
                show_progress_bar=False,
            )
        arr = np.asarray(vecs, dtype=np.float32)
        if arr.ndim == 1:
            arr = arr.reshape(1, -1)
        assert arr.shape[1] == spec.dimension, f"Expected dim {spec.dimension}, got {arr.shape[1]}"
        return arr
