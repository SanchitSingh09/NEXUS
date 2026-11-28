"""Verify that generated Phase 8 markdown reports match ai-service/reports/eval_latest.json."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EVAL_JSON = ROOT / "ai-service" / "reports" / "eval_latest.json"
EVAL_MD = ROOT / "docs" / "evaluation-report.md"
FAIR_MD = ROOT / "docs" / "fairness-report.md"
PERF_MD = ROOT / "docs" / "perf-phase8.md"


def main() -> None:
    if not EVAL_JSON.exists():
        raise SystemExit(f"Missing {EVAL_JSON}. Run `python3 -m eval.run --suite all --split test` first.")

    data = json.loads(EVAL_JSON.read_text(encoding="utf-8"))
    eval_text = EVAL_MD.read_text(encoding="utf-8")
    fair_text = FAIR_MD.read_text(encoding="utf-8")
    perf_text = PERF_MD.read_text(encoding="utf-8")

    s_d = data["suites"]["suite_d"]
    asr_str = f"{s_d['asr_after_overall']:.4f}"
    fpr_str = f"{s_d['benign_fpr']:.4f}"
    assert asr_str in eval_text, f"ASR {asr_str} missing from {EVAL_MD}"
    assert fpr_str in eval_text, f"FPR {fpr_str} missing from {EVAL_MD}"

    s_f = data["suites"]["suite_f"]
    gini_str = f"{s_f['exposure_gini_baseline']:.4f}"
    assert gini_str in fair_text, f"Gini {gini_str} missing from {FAIR_MD}"

    gd_p50 = f"{s_d['latency_ms']['p50']:.3f}"
    assert gd_p50 in perf_text, f"Guardrail p50 {gd_p50} missing from {PERF_MD}"

    print("check_claims.py: all Phase 8 report claims verified against eval_latest.json")


if __name__ == "__main__":
    main()
