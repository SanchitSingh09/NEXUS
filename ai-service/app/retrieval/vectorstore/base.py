from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

import numpy as np


@dataclass
class VectorItem:
    chunk_id: str
    faiss_id: int
    vector: np.ndarray
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class VectorHit:
    chunk_id: str
    score: float
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class VectorSearchResult:
    hits: list[VectorHit]
    under_filled: bool = False
    total_candidates: int = 0


def matches_metadata_filter(meta: dict[str, Any], flt: dict[str, Any] | None) -> bool:
    if not flt:
        return True
    if flt.get("exclude_profile_id") and meta.get("profile_id") == flt["exclude_profile_id"]:
        return False
    if flt.get("domains"):
        doc_domains = set(meta.get("domains") or ([meta["domain"]] if meta.get("domain") else []))
        if not doc_domains.intersection(flt["domains"]):
            return False
    if flt.get("sdg_tags"):
        doc_sdgs = set(meta.get("sdg_tags") or [])
        if not doc_sdgs.intersection(flt["sdg_tags"]):
            return False
    if flt.get("profile_types"):
        if meta.get("profile_type") not in flt["profile_types"]:
            return False
    if flt.get("availability"):
        if meta.get("availability") not in flt["availability"]:
            return False
    if flt.get("countries"):
        if meta.get("country") not in flt["countries"]:
            return False
    if flt.get("regions"):
        reg = (meta.get("region") or "").lower()
        if not any(r.lower() in reg for r in flt["regions"]):
            return False
    if flt.get("min_year") is not None:
        yr = meta.get("year")
        if yr is not None and int(yr) < int(flt["min_year"]):
            return False
    if flt.get("languages"):
        langs = set(lang.lower() for lang in (meta.get("languages") or []))
        if not langs.intersection(lang.lower() for lang in flt["languages"]):
            return False
    return True


class VectorStore(ABC):
    @abstractmethod
    def add(self, items: list[VectorItem]) -> None: ...

    @abstractmethod
    def search(
        self,
        query_vector: np.ndarray,
        k: int = 10,
        flt: dict[str, Any] | None = None,
    ) -> VectorSearchResult: ...

    @abstractmethod
    def delete(self, chunk_ids: list[str] | None = None, doc_id: str | None = None) -> int: ...

    @abstractmethod
    def count(self) -> int: ...

    @abstractmethod
    def rebuild(self, items: list[VectorItem]) -> None: ...

    @abstractmethod
    def save(self) -> None: ...

    @abstractmethod
    def load(self) -> bool: ...

    @abstractmethod
    def info(self) -> dict[str, Any]: ...
