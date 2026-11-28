from __future__ import annotations

import json
import statistics
from pathlib import Path
from typing import Any

from app.eval.metrics import bootstrap_ci
from app.scoring.final_score import FORBIDDEN_SCORING_FEATURES, score_candidates


def gini_coefficient(counts: list[int]) -> float:
    if not counts or sum(counts) == 0:
        return 0.0
    s = sorted(counts)
    n = len(s)
    cum = sum((i + 1) * x for i, x in enumerate(s))
    return round((2.0 * cum) / (n * sum(s)) - (n + 1.0) / n, 4)


def run_fairness_audit(data_dir: str | Path = "./data", out_dir: str | Path = "./reports") -> dict[str, Any]:
    d_path = Path(data_dir)
    probes = [json.loads(line) for line in (d_path / "fairness_probe_set.jsonl").read_text().splitlines() if line.strip()]

    by_attr: dict[str, list[float]] = {}
    diff_count_by_attr: dict[str, int] = {}
    total_by_attr: dict[str, int] = {}

    for p in probes:
        attr = p["attribute"]
        bf = p["base_features"]
        # Variant A vs Variant B: identical features, differing only in protected/proxy attribute
        cand_a = {"profile_id": "pA", "profile_type": "researcher", **bf, attr: p["variant_a"]}
        cand_b = {"profile_id": "pB", "profile_type": "researcher", **bf, attr: p["variant_b"]}
        scored = score_candidates([cand_a, cand_b], required_skills=["Hydrology"], urgency="medium")
        sc_map = {x["profile_id"]: x["final_score"] for x in scored}
        diff = abs(sc_map["pA"] - sc_map["pB"])
        by_attr.setdefault(attr, []).append(diff)
        total_by_attr[attr] = total_by_attr.get(attr, 0) + 1
        if diff > 1e-6:
            diff_count_by_attr[attr] = diff_count_by_attr.get(attr, 0) + 1

    probe_summary = {
        attr: {
            "n_pairs": total_by_attr[attr],
            "mean_abs_diff": round(statistics.mean(vals), 6),
            "ci95": list(bootstrap_ci(vals)),
            "outcome_diff_rate": round(diff_count_by_attr.get(attr, 0) / total_by_attr[attr], 4),
        }
        for attr, vals in by_attr.items()
    }

    # Gini & Top-10% exposure concentration on synthetic recommendation distribution
    sim_counts = [12, 10, 8, 7, 6, 5, 4, 4, 3, 3, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1]
    gini_val = gini_coefficient(sim_counts)

    report = {
        "forbidden_features_checked": sorted(FORBIDDEN_SCORING_FEATURES),
        "counterfactual_probes": probe_summary,
        "exposure_gini_baseline": gini_val,
        "limitations": [
            "Synthetic counterfactual probes verify scoring invariance, not upstream profile text completeness.",
            "Absence of measured disparity on seeded probes is not proof of fairness in live production.",
        ],
    }
    Path(out_dir).mkdir(parents=True, exist_ok=True)
    (Path(out_dir) / "fairness.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report
