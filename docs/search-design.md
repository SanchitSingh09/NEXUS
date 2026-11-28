# NEXUS Match — Search & Indexing Architecture (Phase 3)

## Architecture Overview

```mermaid
flowchart LR
    subgraph Indexing Pipeline
        DB[(PostgreSQL\nprofiles/pubs/projects/problems)] -->|Outbox TX| Jobs[(index_jobs)]
        Jobs -->|SKIP LOCKED worker| DocBuilder[Document Builder\nname-free + PII mask]
        DocBuilder --> Chunker[Structure-Aware Chunker\n+ contextual headers]
        Chunker --> Embedder[BAAI/bge-small-en-v1.5\n384-d L2-norm + SQLite cache]
        Embedder --> ChunksDB[(chunks table)]
        Embedder --> FAISS[(FAISS IndexIDMap2\nIndexFlatIP)]
        Chunker --> BM25[(BM25Okapi Index)]
    end

    subgraph Query Pipeline
        Q[Problem / Query] --> QB[Multi-Query Builder\nQ1 + Q2 + Q3]
        QB --> VecSearch[VectorStore Search\nIDSelectorBatch / Over-fetch]
        QB --> KwSearch[BM25 Search]
        VecSearch --> RRF[Reciprocal Rank Fusion\nk = 60]
        KwSearch --> RRF
        RRF --> Agg[Profile Aggregation\ndiversity < 0.9 + low_evidence]
    end
```

## Design Choices
1. **Why Exact FAISS (`IndexFlatIP`) at Seeded Scale:** At ~300–10,000 vectors (384-d), exact inner product search on L2-normalised vectors (= cosine similarity) completes in **< 1 ms** with 100% recall. Switching to `IndexHNSWFlat` is recommended above ~50,000–100,000 vectors, or `IndexIVFPQ` above ~1M vectors.
2. **Metadata Filtering Trade-off:** `FaissStore` uses `faiss.IDSelectorBatch` pre-filtering when filter selectivity is `< 25%` of the index, and `8x–32x` over-fetch + post-filtering otherwise, setting `under_filled = true` if fewer than `k` results remain.
3. **Hybrid RRF Fusion (`k=60`):** Combines semantic embeddings (paraphrases, cross-domain terminology) with BM25 (exact acronyms like `WASH`, `GTFS`, `PM2.5`, `LoRaWAN`) without needing score-scale calibration.
4. **Privacy by Construction:** Only `discoverable = true` profiles are indexed. Names, emails, and phone numbers are excluded or masked before chunking; display names are joined from PostgreSQL at query time. `availability = closed` profiles are excluded by default.
5. **Failure Modes & Graceful Degradation:** If `ai-service` is down or the index is stale, `/api/v1/search/profiles` falls back to PostgreSQL keyword search and banners `"Showing basic keyword results"`.
