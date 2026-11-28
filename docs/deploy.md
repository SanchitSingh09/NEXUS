# Deployment Guide — Fresh VM to Running NEXUS Match (< 60 min)

1. Install Docker Engine + Docker Compose v2 (`docker --version`, `docker compose version`).
2. Clone repository and copy `.env.example` -> `.env` and `ai-service/.env.example` -> `ai-service/.env` with strong secrets (`openssl rand -hex 32`).
3. Start core stack: `make up` (waits for `postgres`, `redis`, `ai-service`, `web`, and `proxy` healthchecks).
4. Apply schema migrations and seed: `make migrate && make seed`.
5. Verify `/api/v1/health`, `/api/v1/ready`, and `/status` on port `8080`.
6. Optional profiles: `--profile llm` (Ollama), `--profile obs` (Prometheus, Grafana, Alertmanager, OTel).
