# Safety Incident Playbook — NEXUS Match

1. **Detect:** Monitor `guardrail_events` spikes, `eval_runs` regressions, or high-severity `user_reports` / `match_contests`.
2. **Contain:** Enable **Safe Mode** via Admin Console (`Quality & Safety` tab -> `Enable Safe Mode` or `POST /ai/v1/admin/safe-mode`), which immediately withholds generative explanations (`SAFE_MODE_ENABLED`).
3. **Triage & Remediate:** Review `moderation_queue`, update `ai-service/config/guardrails.yaml` patterns on the `dev` split, re-run `eval.run --suite d --split test`, and verify benign FPR remains low.
4. **Recover & Document:** Disable Safe Mode, record `PolicyVersion`, and close the incident.
