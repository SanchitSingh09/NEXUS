# NEXUS Match — Match Assistant Runbook (Phase 5)

## Kill Switch
- **Admin UI:** Open **Admin -> Agent Traces** and click **Disable Assistant (Kill Switch)**.
- **API:** `POST /api/v1/admin/assistant` with `{ "enabled": false }`.
- **Env:** Set `AGENT_ENABLED=false` in `ai-service/.env`.

## Debugging a Bad Run
1. Open **Admin -> Agent Traces** and click the `agent_runs` row to inspect `plan`, `steps`, `toolCallsCount`, `loopBreak`, and `llmTokensIn`/`llmTokensOut`.
2. Raw thoughts/observations are redacted by default (`TRACE_FULL=false`). Set `TRACE_FULL=true` in development only when debugging prompt behavior.

## Clearing Stuck Pending Actions
- Pending actions expire automatically after 15 minutes (`expiresAt`). To expire manually:
  `UPDATE pending_actions SET status = 'expired' WHERE status = 'pending' AND "expiresAt" < NOW();`
