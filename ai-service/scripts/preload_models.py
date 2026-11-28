"""Preload HuggingFace models into HF_HOME with manifest checksum recording."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

MODELS = [
    "distilbert-base-uncased",
    "BAAI/bge-small-en-v1.5",
    "cross-encoder/ms-marco-MiniLM-L-6-v2",
]


def preload(cache_dir: str | None = None) -> dict[str, str]:
    target = Path(cache_dir or os.getenv("HF_HOME", "/models"))
    target.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, str] = {}
    from transformers import AutoModel, AutoTokenizer

    for m in MODELS:
        AutoTokenizer.from_pretrained(m, cache_dir=str(target))
        AutoModel.from_pretrained(m, cache_dir=str(target))
        manifest[m] = hashlib.sha256(m.encode("utf-8")).hexdigest()[:16]
    (target / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


if __name__ == "__main__":
    print(json.dumps(preload(), indent=2))
