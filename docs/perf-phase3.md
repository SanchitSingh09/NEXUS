# Phase 3 Search Performance Benchmark

- **Machine:** Darwin 25.6.0 (arm64), Python 3.10.13, CPU threads=8
- **Seeded Index:** 323 chunks (`structure_aware`, `BAAI/bge-small-en-v1.5`)
- **Workload:** 200 queries per mode on CPU

| Mode | p50 Latency (ms) | p95 Latency (ms) | Target |
| :--- | ---: | ---: | :--- |
| Semantic-only | 14.21 | 16.69 | < 500 ms |
| Keyword (BM25) | 0.46 | 0.71 | < 100 ms |
| Hybrid (RRF + Aggregation) | 14.88 | 17.43 | < 500 ms |

## Exact (`IndexFlatIP`) vs Approximate (`IndexHNSWFlat`) Scaling

| Vector Count | Exact FlatIP (ms/query) | HNSW (ms/query) | HNSW Recall@10 |
| ---: | ---: | ---: | ---: |
| 10,000 | 0.46 | 0.27 | 0.29 |
| 100,000 | 5.26 | 0.22 | 0.055 |
