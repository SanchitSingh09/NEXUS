# NEXUS Match — Learning Pipeline Runbook (Phase 7)

## Commands
- **Simulate synthetic data:** `cd ai-service && python3 -m app.learning.simulator --problems 200 --seed 7`
- **Run full offline evaluation & negative control:** `cd ai-service && python3 -m eval.learning_experiment`
- **Rollback to baseline:** Click **Rollback to Baseline** in **Admin -> Learning Lab** or `POST /api/v1/admin/learning` with `{ "action": "rollback" }`.
