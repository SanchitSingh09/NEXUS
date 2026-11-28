# NEXUS Match — Data Architecture & Lifecycle (Phase 12)

| Data Type | System of Record | Store | Why | Retention | Backup | Privacy Class |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Users, profiles, problems, matches | PostgreSQL | PostgreSQL | ACID relational integrity | Account lifetime | Daily pg_dump | `personal_data` / `public_or_private` |
| Semantic vectors | PostgreSQL `chunks` | FAISS (default) / `PgVectorStore` (alt) | Measured fastest local ANN without pgvector C ext | Rebuildable | Snapshot + rebuild | `derived_ai_data` |
| Keyword index | PostgreSQL `chunks` | BM25 / Postgres FTS | Lexical precision | Rebuildable | Rebuildable | `derived_ai_data` |
| Geocoding cache | `geocode_cache` | PostgreSQL | Respect Nominatim limits | 180 days | Included in pg_dump | `derived_geo_cache` |
| Notifications outbox | `notifications_outbox` | PostgreSQL | Idempotent delivery + retries | 30 days | Included in pg_dump | `personal_data_ephemeral` |
| Uploaded documents | `content_files` | Object storage / local private dir | Random object keys, scanned | Owner-controlled | Included in backup | `private_user_upload` |
| Knowledge graph | `graph_nodes`, `graph_edges` | PostgreSQL | Single backup & ACID visibility | Rebuildable | Included in pg_dump | `derived_ai_data` |
| LLM traces | `ai_requests` + OTel | PostgreSQL / OTel | Cost & latency telemetry (`TRACE_FULL=false`) | 30 days | Included in pg_dump | `operational_telemetry` |

## Cross-Store Deletion Propagation
`propagate_deletion()` clears all 13 stores (`postgresql_relational`, `vector_index`, `bm25_index`, `graph_nodes_edges`, `object_storage_files`, `ocr_extracted_text`, `translations`, `agent_memories`, `notifications_outbox`, `channel_identities`, `caches`, `llm_traces`, `external_links`) and records a `DeletionLedger` entry.
