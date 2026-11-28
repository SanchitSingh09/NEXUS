# NEXUS Match — Multi-Agent Team Builder Runbook (Phase 6)

## Re-run or Replay a Team Run
- **Re-run:** `POST /api/v1/problems/<id>/team-runs`
- **Replay Blackboard:** `GET /api/v1/problems/<id>/team-runs/<runId>/replay?until_seq=N`

## Disable Multi-Agent Feature (Kill Switch)
- **Admin UI:** Open **Admin -> Team Lab** and click **Disable Multi-Agent Team Builder**.
- **API:** `POST /api/v1/admin/teams` with `{ "enabled": false }`.
