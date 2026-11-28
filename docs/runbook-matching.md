# NEXUS Match — Matching Pipeline Runbook (Phase 4)

## Run Matching for a Problem
- **Via UI:** Open `/problems/<id>` as the problem owner or admin and click **Find matches**.
- **Via API:** `POST /api/v1/problems/<id>/matches/run` (returns `202 { run_id, stream_url, poll_url }`).

## Invalidate Caches & Re-Run
- Pass `{ "force_refresh": true }` to `POST /api/v1/problems/<id>/matches/run` to bypass `explanation_cache`.
- Or clear cache rows in PostgreSQL: `DELETE FROM explanation_cache;`

## Tune Scoring Weights
- Edit `ai-service/config/scoring.yaml` (all weights must remain within `[0.02, 0.60]`, and `version` should be bumped).

## Debug a Bad Explanation
1. Open **Admin -> Match Lab** or query `GET /api/v1/admin/match-runs/<run_id>` to inspect `stats.dropped_claim_details`, `timings_ms`, and per-claim `verification` scores.
2. Check `ai_requests` and `feedback_events` (`eventType = 'explanation_rating'`).
