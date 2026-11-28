# Vector Storage Experiment Report (FAISS vs PgVectorStore)

- **Machine:** `Darwin arm64 Python 3.10.13`
- **Native `pgvector` C Extension Installed:** `False`
- **Decision Rule:** Choose pgvector if native C extension is installed and p95 < 100 ms at 100k vectors with recall >= 0.95; otherwise FAISS.
- **Selected Default:** `faiss` (with `PgVectorStore` tested as an alternative behind `VectorStore`).

| Vectors | FAISS Build (ms) | PgVector Build (ms) | FAISS p50 (ms) | FAISS p95 (ms) | PgVector p50 (ms) | PgVector p95 (ms) | Top-10 Overlap |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1000 | 1.96 | 4.66 | 0.953 | 1.112 | 1.146 | 1.474 | 1.0000 |
| 10000 | 21.04 | 43.88 | 8.995 | 9.767 | 12.721 | 13.685 | 1.0000 |
