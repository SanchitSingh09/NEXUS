# Capacity Plan & Scaling Roadmap — NEXUS Match

## 1. Measured Reference Capacity
- **Hardware:** Apple M1 (`arm64`), 8 cores, 8 GB RAM.
- **Sustained Target:** 20 concurrent users on non-LLM API/guardrail/explainability endpoints (see `docs/load-report.md` for exact RPS and p50/p95/p99).
- **First Bottleneck:** Local LLM concurrency (`LLM_MAX_CONCURRENCY=2`) and 8 GB RAM limit (~2.6 GB for Q4_K_M 3B + ~450 MB per `ai-service` worker + ~1 GB Postgres).

## 2. Cost Estimate (1,000 Requests & Monthly)
- **Local Single-Host (Student Tier):** \$0 marginal API cost; ~\$10–\$20/month equivalent on a 4-vCPU / 8 GB VPS.
- **Hosted Small-Model API Fallback (~1,000 requests/day @ ~800 tokens/req):** ~\$0.12–\$0.25 per 1,000 LLM requests (~$\$4–\$8/month), bounded by `DAILY_TOKEN_BUDGET=500000`.

## 3. Scaling Plan (10x & 100x)
| Scale | Target VUs | Changes Required | Effort |
|---|---:|---|---|
| **10x** | 200 | Managed Postgres + read replica, 2–3 stateless `web` replicas behind Caddy/LB, GPU vLLM/llama.cpp server with continuous batching, Qdrant/pgvector | Medium (1–2 weeks) |
| **100x** | 2,000 | Dedicated Kubernetes/ECS autoscaling, Redis Cluster, multi-region CDN, dedicated GPU inference pool + semantic cache tier | High (1–2 months) |
