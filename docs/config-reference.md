# Configuration Reference — NEXUS Match

All configuration follows 12-factor environment injection. Secrets are never committed to git or baked into images.

| Variable | Default | Required | Secret? | Description |
|---|---|---|---|---|
| `NODE_ENV` | `development` | Yes | No | Runtime mode (`development` / `production`) |
| `DATABASE_URL` | — | Yes | Yes | PostgreSQL connection URI |
| `REDIS_URL` | `redis://127.0.0.1:6379/0` | No | No | Redis URL for caching, rate limits, and pub/sub |
| `JWT_ACCESS_SECRET` | — | Yes | Yes | HS256 secret for access tokens |
| `JWT_REFRESH_SECRET` | — | Yes | Yes | HS256 secret for refresh tokens |
| `SERVICE_SHARED_SECRET` | — | Yes | Yes | Shared token between Next.js API and `ai-service` |
| `SERVICE_SHARED_SECRET_PREV` | `""` | No | Yes | Previous shared token accepted during zero-downtime rotation |
| `AI_SERVICE_URL` | `http://127.0.0.1:8000` | Yes | No | Internal URL of `ai-service` |
| `LLM_PROVIDER` | `fake` | No | No | `ollama`, `vllm`, `openai_compat`, or `fake` |
| `LLM_MODEL` | `qwen2.5:3b` | No | No | Active LLM model identifier |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | No | No | Ollama server URL |
| `AI_WORKERS` | `1` | No | No | Uvicorn worker count (keep 1–2 on 8 GB hosts) |
| `LLM_MAX_CONCURRENCY` | `2` | No | No | Global LLM semaphore limit |
| `DAILY_TOKEN_BUDGET` | `500000` | No | No | Global daily LLM token cap |
| `BACKUP_ENCRYPTION_KEY` | — | Prod | Yes | Passphrase/key for encrypted backups |
