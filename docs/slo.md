# Service-Level Objectives (SLOs) & Capacity Targets — NEXUS Match

**Reference Host:** Single-machine Apple M1 (`arm64`), 8 CPU cores, 8 GB RAM, local PostgreSQL + Redis + Docker Compose.
**Honest Framing:** This is a single-host student/reference deployment. **High availability (HA) is not claimed**—the single host, PostgreSQL instance, and reverse proxy are single points of failure.

## 1. User-Journey SLIs, SLOs, Windows & Error Budgets

| Journey | SLI (Measurement) | SLO Target | Window | Monthly Error Budget |
|---|---|---|---|---|
| Web Pages & CRUD API | `http_requests_total{status!~"5.."}` / total; `http_request_duration_seconds` p95 | 99.5% availability; p95 < 400 ms | 30 days | 3.6 hours |
| Hybrid Search (Phase 3) | `/api/v1/search/profiles` success rate & p95 latency | 99.0% availability; p95 < 800 ms | 30 days | 7.2 hours |
| Problem Analysis (Phase 2) | `/api/v1/ai/problems/structure` non-4xx success; p95 latency | 98.0% success; p95 < 12 s | 30 days | 14.4 hours |
| Match Run (Phase 4) | First result latency; full run completion; success rate | First < 12 s, all < 30 s; 97.0% success | 30 days | 21.6 hours |
| Match Assistant (Phase 5) | SSE time-to-first-token p95; run completion rate | TTFT p95 < 6 s; 95.0% completion | 30 days | 36.0 hours |
| Team Assembly (Phase 6) | First proposal latency; completion rate | First < 25 s; 95.0% completion | 30 days | 36.0 hours |
| Guardrail Overhead (Phase 8) | Rule-based `run_guardrail_pipeline` p95 added latency | p95 < 150 ms | 30 days | — |
| Data Durability | PostgreSQL nightly dump + optional WAL | RPO <= 24 h (1 h w/ WAL); RTO < 2 h | Per incident | 0 acknowledged writes lost |
| Safety SLIs | `nexus_unconfirmed_side_effects_total`, `nexus_canary_leaks_total` | **0 occurrences** | Continuous | **0** (any event is Sev-1) |

## 2. Capacity Assumptions (Single-Host 8 GB M1)
- **Target Concurrent Users:** 20 concurrent users (~120–240 req/min).
- **Corpus Size:** ~200–1,000 indexed profiles/problems, ~5,000 chunks in FAISS + BM25.
- **LLM Concurrency:** Max 2–4 concurrent inference requests (global semaphore + per-user fair queue).

## 3. Degraded Modes Ladder

| Level | Mode | Trigger | User-Visible Behaviour |
|---|---|---|---|
| `0` | Normal | All breakers closed | Full hybrid retrieval, reranking, grounded RAG explanations |
| `1` | Reranker Skipped | Reranker breaker open or p95 > 2 s | Hybrid RRF scores only; banner notes reduced precision |
| `2` | Explanations Withheld | LLM breaker open or Safe Mode enabled | Scores & citations only; no generated rationale |
| `3` | Semantic Only | BM25/keyword index unavailable | FAISS dense search only |
| `4` | DB Full-Text Fallback | Vector index missing/rebuilding | PostgreSQL `ILIKE`/FTS fallback |
| `5` | Safe Mode | Manual admin kill-switch or guardrail fault | All generative AI withheld (`SAFE_MODE_ENABLED`) |

## 4. Error-Budget Policy
When a journey's 30-day error budget is exhausted (or burn rate exceeds `14x` over 1 h / `6x` over 6 h), **all new feature work pauses** and engineering effort shifts exclusively to reliability, latency, and fault remediation until the burn rate stabilizes below `1x`.
