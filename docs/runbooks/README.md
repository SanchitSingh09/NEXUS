# Runbooks Index — NEXUS Match

| Alert / Failure | First Check | Mitigation |
|---|---|---|
| **CanaryLeakDetected** (`canary-leak`) | Inspect `guardrail_events` & recent `ai_requests` | Enable Safe Mode (`POST /ai/v1/ops/degradation {"level": 5}`) |
| **UnconfirmedSideEffectDetected** | Audit `agent_traces` for affected `run_id` | Enable Safe Mode; verify `lint_tool_registry` gates |
| **LLMCircuitBreakerOpen** (`llm-down`) | `docker compose logs ollama ai-service` | System auto-degrades to Level 2 (`scores only`); restart LLM |
| **HighHttpErrorRate** | Filter JSON logs by `request_id` / `trace_id` | Roll back release (`git checkout <prev-sha> && make up`) |
| **Backup / Restore Failure** | Check `./backups/*.sha256` & Postgres disk space | Re-run `bash scripts/backup.sh` and `bash scripts/restore.sh` |
