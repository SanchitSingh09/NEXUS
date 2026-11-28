from __future__ import annotations

from typing import Any

import numpy as np

from app.learning.dataset import FEATURE_COLUMNS, assert_no_forbidden_features, load_learning_config
from app.learning.rankers import Ranker


def check_monotone_perturbation(ranker: Ranker, X_sample: np.ndarray) -> bool:
    """Verify increasing relevance (col 0) never lowers the score."""
    if len(X_sample) == 0:
        return True
    s1 = ranker.score(X_sample)
    X_up = X_sample.copy()
    X_up[:, 0] = np.minimum(1.0, X_up[:, 0] + 0.15)
    s2 = ranker.score(X_up)
    return bool(np.all(s2 >= s1 - 1e-6))


def evaluate_promotion_gates(
    *,
    eval_metrics: dict[str, Any],
    passes_sample_gate: bool,
    ranker: Ranker,
    X_sample: np.ndarray,
    shuffled_eval_metrics: dict[str, Any] | None = None,
    learning_config_path: str = "./config/learning.yaml",
) -> dict[str, Any]:
    cfg = load_learning_config(learning_config_path).get("promotion_gates", {})
    reasons: list[str] = []

    # G1: Data gate
    g1 = passes_sample_gate
    if not g1:
        reasons.append("G1_FAIL: real-data sample threshold not met")

    # G2: Quality gate
    ci_lo = float(eval_metrics["paired_ndcg5_delta_ci95"][0])
    delta = float(eval_metrics["paired_ndcg5_delta"])
    imp_tied = float(eval_metrics["improved_share"]) + float(eval_metrics["tied_share"])
    g2 = (ci_lo > 0.0) or (
        delta >= float(cfg.get("min_ndcg5_delta", 0.01))
        and imp_tied >= float(cfg.get("min_improved_or_tied_share", 0.60))
    )
    if not g2:
        reasons.append(f"G2_FAIL: delta={delta}, ci_lo={ci_lo}, improved_or_tied={imp_tied}")

    # G3: No-harm slice & concentration gate
    max_drop = float(cfg.get("max_slice_drop", 0.05))
    slice_ok = True
    for k, v in (eval_metrics.get("slices") or {}).items():
        base_v = (eval_metrics.get("baseline_slices") or {}).get(k, v)
        if base_v - v > max_drop:
            slice_ok = False
            reasons.append(f"G3_FAIL: slice {k} dropped {base_v}->{v}")
            break
    conc_diff = float(eval_metrics["top3_concentration"]) - float(eval_metrics["baseline_top3_concentration"])
    conc_ok = conc_diff <= float(cfg.get("max_concentration_increase", 0.05))
    if not conc_ok:
        reasons.append(f"G3_FAIL: concentration increased by {conc_diff:.4f}")
    g3 = slice_ok and conc_ok

    # G4: Safety gate
    try:
        assert_no_forbidden_features(FEATURE_COLUMNS)
        no_forb = True
    except ValueError:
        no_forb = False
    mono_ok = check_monotone_perturbation(ranker, X_sample)
    lat_ok = float(eval_metrics["latency_30_cands_ms"]) <= float(cfg.get("max_latency_ms_30_cands", 20.0))
    g4 = no_forb and mono_ok and lat_ok
    if not g4:
        reasons.append(f"G4_FAIL: no_forb={no_forb}, mono={mono_ok}, lat={eval_metrics['latency_30_cands_ms']}")

    # G5: Negative-control gate (shuffled-label model must NOT pass G2)
    g5 = True
    if shuffled_eval_metrics is not None:
        sh_delta = float(shuffled_eval_metrics["paired_ndcg5_delta"])
        sh_ci_lo = float(shuffled_eval_metrics["paired_ndcg5_delta_ci95"][0])
        if sh_ci_lo > 0.0 or sh_delta >= float(cfg.get("min_ndcg5_delta", 0.01)):
            g5 = False
            reasons.append("G5_FAIL: shuffled-label negative control unexpectedly passed quality gate")

    all_passed = g1 and g2 and g3 and g4 and g5
    return {
        "passed": all_passed,
        "gates": {"G1_data": g1, "G2_quality": g2, "G3_no_harm": g3, "G4_safety": g4, "G5_negative_control": g5},
        "reasons": reasons,
    }
