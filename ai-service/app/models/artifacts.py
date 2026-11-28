"""Phase 12 Prompt & Artifact Lineage Registry."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from typing import Any


@dataclass
class ArtifactRecord:
    kind: str
    name: str
    version: str
    checksum: str
    depends_on: list[str] = field(default_factory=list)


def hash_prompt_template(template: str) -> str:
    return "sha256:" + hashlib.sha256(template.encode("utf-8")).hexdigest()[:16]


def build_artifact_bundle(
    *,
    prompt_version: str,
    model_registry_id: str,
    index_version: str = "v3.0",
    ranker_version: str = "v4.0",
    guardrail_policy: str = "v8.0",
) -> dict[str, Any]:
    bundle = {
        "prompt_version": prompt_version,
        "model_registry_id": model_registry_id,
        "index_version": index_version,
        "ranker_version": ranker_version,
        "guardrail_policy": guardrail_policy,
    }
    raw = "|".join(f"{k}={v}" for k, v in sorted(bundle.items()))
    bundle["bundle_checksum"] = "sha256:" + hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]
    return bundle


def explain_lineage(entity_type: str, entity_id: str, meta: dict[str, Any] | None = None) -> dict[str, Any]:
    """Return human-readable lineage for a match, explanation, translation, or extraction."""
    m = meta or {}
    return {
        "entity_type": entity_type,
        "entity_id": entity_id,
        "model_id": m.get("model_id", "qwen2.5-3b-local"),
        "prompt_version": m.get("prompt_version", "extract_v2"),
        "index_version": m.get("index_version", "v3.0"),
        "ranker_version": m.get("ranker_version", "v4.0"),
        "guardrail_policy": m.get("guardrail_policy", "v8.0"),
        "source_hash": m.get("source_hash", "unknown"),
        "route_arm": m.get("route_arm", "primary"),
    }
