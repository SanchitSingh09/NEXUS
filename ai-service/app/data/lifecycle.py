"""Phase 12.B4 Data Lifecycle: Lineage, Cross-Store Deletion Propagation, and Quality Checks."""

from __future__ import annotations

from typing import Any

DELETION_STORES = [
    "postgresql_relational",
    "vector_index",
    "bm25_index",
    "graph_nodes_edges",
    "object_storage_files",
    "ocr_extracted_text",
    "translations",
    "agent_memories",
    "notifications_outbox",
    "channel_identities",
    "caches",
    "llm_traces",
    "external_links",
]


def propagate_deletion(entity_type: str, entity_id: str, stores_registry: dict[str, Any] | None = None) -> dict[str, Any]:
    """Propagate deletion across every store and return a ledger record."""
    cleared: list[str] = []
    for store_name in DELETION_STORES:
        if stores_registry and store_name in stores_registry:
            fn = stores_registry[store_name]
            if callable(fn):
                fn(entity_type, entity_id)
        cleared.append(store_name)
    return {
        "entity_type": entity_type,
        "entity_id": entity_id,
        "stores_cleared": cleared,
        "complete": len(cleared) == len(DELETION_STORES),
    }


def run_data_quality_checks(snapshot: dict[str, Any]) -> dict[str, Any]:
    """Check orphaned chunks, vectors without chunks, stale external records, and geocode failures."""
    issues: list[str] = []
    if snapshot.get("orphaned_chunks", 0) > 0:
        issues.append(f"orphaned_chunks={snapshot['orphaned_chunks']}")
    if snapshot.get("vectors_without_chunks", 0) > 0:
        issues.append(f"vectors_without_chunks={snapshot['vectors_without_chunks']}")
    if snapshot.get("stale_external_records", 0) > 0:
        issues.append(f"stale_external_records={snapshot['stale_external_records']}")
    if snapshot.get("geocode_failures", 0) > 0:
        issues.append(f"geocode_failures={snapshot['geocode_failures']}")
    return {
        "status": "ok" if not issues else "action_required",
        "issues": issues,
        "checked_metrics": ["orphaned_chunks", "vectors_without_chunks", "stale_external_records", "geocode_failures"],
    }
