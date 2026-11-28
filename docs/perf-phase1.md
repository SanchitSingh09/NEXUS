# Phase 1 CPU Performance Benchmark

- **Machine:** Darwin 25.6.0 (arm64), Python 3.10.13, CPU threads=8
- **Workload:** 30 sequential requests per endpoint on ~150-token text (CPU-only, `torch.inference_mode()`)

| Endpoint | p50 Latency (ms) | p95 Latency (ms) | Target |
| :--- | ---: | ---: | :--- |
| `POST /ai/v1/analyze/tokens` | 6.57 | 7.84 | < 300 ms |
| `POST /ai/v1/analyze/attention` | 23.73 | 65.38 | < 2000 ms |
| `POST /ai/v1/analyze/text-report` | 24.46 | 37.48 | < 300 ms |
| `POST /ai/v1/analyze/embedding-info` | 99.97 | 141.78 | < 500 ms |
