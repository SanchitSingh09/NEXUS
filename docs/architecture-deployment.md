# Deployment Architecture — NEXUS Match

## 1. Runtime Topology & Network Zones
```mermaid
flowchart LR
  Browser -->|"HTTPS :443 / :8080"| Caddy["Caddy Reverse Proxy (frontend net)"]
  Caddy -->|"HTTP :3000"| Web["Next.js Web + API (frontend + app_net)"]
  Web -->|"X-Service-Secret"| AI["FastAPI AI Service (app_net)"]
  Web -->|"SQL :5432"| PG["PostgreSQL 16 (data_net)"]
  Web -->|"RESP :6379"| Redis["Redis 7 (data_net)"]
  AI --> PG
  AI --> Redis
  AI -->|"Optional LLM"| Ollama["Ollama (llm profile)"]
  Worker["Background Worker (SKIP LOCKED)"] --> PG
```

## 2. Single-Host Honest Limits
- **Single Points of Failure:** Host OS, Caddy proxy, single PostgreSQL instance, and single Uvicorn `ai-service` worker. High availability is **not** claimed.
- **Network Isolation:** `app_net` and `data_net` are `internal: true` in `docker-compose.yml`; Caddy explicitly returns `403` for external `/ai/*` requests.
