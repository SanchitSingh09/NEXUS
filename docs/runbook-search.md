# Search & Indexing Operations Runbook

## Full Index Rebuild (Zero-Downtime Snapshot Swap)
```bash
cd ai-service
python3 -m app.retrieval.rebuild --collection all --chunker structure_aware
```

## Consistency Check & Repair
```bash
cd ai-service
python3 -m app.retrieval.verify          # exits 1 if orphans or missing docs exist
python3 -m app.retrieval.verify --repair # repairs automatically
```

## Switching Vector Backends
Set `VECTOR_BACKEND=faiss` (default) or `VECTOR_BACKEND=chroma` in `ai-service/.env` and run `python3 -m app.retrieval.rebuild --collection all`.

## Recovering from a Stale Index
If `EMBEDDING_MODEL_NAME` or `CHUNKER_NAME` changes, `/ready` reports `index_state: "stale"` and `/ai/v1/search/profiles` returns `503 INDEX_STALE`. Run `python3 -m app.retrieval.rebuild --collection all` (or click **Rebuild All Indexes** in the Admin **Search Lab** tab) to clear the stale state.
