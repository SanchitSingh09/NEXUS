from __future__ import annotations

import math
import random
import statistics
import time
from collections import defaultdict
from typing import Any

import numpy as np

from app.learning.rankers import BaselineRanker, Ranker


def _dcg(rels: list[float], k: int) -> float:
    return sum((2.0**r - 1.0) / math.log2(i + 2) for i, r in enumerate(rels[:k]))


def compute_group_metrics(rows: list[dict[str, Any]], scores: np.ndarray) -> dict[str, Any]:
    by_prob: dict[str, list[tuple[float, dict[str, Any]]]] = defaultdict(list)
    for r, sc in zip(rows, scores):
        by_prob[r["problem_id"]].append((float(sc), r))

    ndcg3s, ndcg5s, mrrs, p3s, ips_ndcg5s = [], [], [], [], []
    per_prob: dict[str, float] = {}
    slice_ndcg5: dict[str, list[float]] = defaultdict(list)
    top3_counts: dict[str, int] = defaultdict(int)
    total_top3 = 0

    for pid, items in by_prob.items():
        items.sort(key=lambda x: (-x[0], x[1]["profile_id"]))
        rels = [float(it[1]["label"]) for it in items]
        ideal = sorted(rels, reverse=True)
        idcg3 = _dcg(ideal, 3)
        idcg5 = _dcg(ideal, 5)
        n3 = _dcg(rels, 3) / idcg3 if idcg3 > 0 else 0.0
        n5 = _dcg(rels, 5) / idcg5 if idcg5 > 0 else 0.0
        ndcg3s.append(n3)
        ndcg5s.append(n5)
        per_prob[pid] = n5

        # Slice tracking
        dom = items[0][1].get("domain", "unknown")
        slice_ndcg5[f"domain:{dom}"].append(n5)
        cold = "cold" if float(items[0][1]["features"][-1]) == 0 else "warm"
        slice_ndcg5[f"history:{cold}"].append(n5)

        # IPS-weighted NDCG@5
        ips_rels = [float(it[1]["label"]) / max(0.1, float(it[1].get("propensity", 1.0))) for it in items]
        ips_ideal = sorted(ips_rels, reverse=True)
        ips_idcg5 = _dcg(ips_ideal, 5)
        ips_ndcg5s.append(_dcg(ips_rels, 5) / ips_idcg5 if ips_idcg5 > 0 else 0.0)

        rr = 0.0
        for idx, r_val in enumerate(rels):
            if r_val > 0:
                rr = 1.0 / (idx + 1)
                break
        mrrs.append(rr)
        p3s.append(sum(1 for r in rels[:3] if r > 0) / min(3, max(1, len(rels))))

        for _, it in items[:3]:
            top3_counts[it["profile_id"]] += 1
            total_top3 += 1

    # Bootstrap 95% CI over problems
    rng = random.Random(42)
    boot_means = []
    if ndcg5s:
        for _ in range(300):
            sample = [rng.choice(ndcg5s) for _ in range(len(ndcg5s))]
            boot_means.append(statistics.mean(sample))
        boot_means.sort()
        ci_lo, ci_hi = round(boot_means[int(0.025 * len(boot_means))], 4), round(boot_means[int(0.975 * len(boot_means))], 4)
    else:
        ci_lo, ci_hi = 0.0, 0.0

    # Top-10% concentration in top-3 slots
    sorted_cnts = sorted(top3_counts.values(), reverse=True)
    top_10pct_n = max(1, int(0.1 * len(sorted_cnts)))
    conc = round(sum(sorted_cnts[:top_10pct_n]) / max(1, total_top3), 4) if sorted_cnts else 0.0

    return {
        "ndcg_3": round(statistics.mean(ndcg3s), 4) if ndcg3s else 0.0,
        "ndcg_5": round(statistics.mean(ndcg5s), 4) if ndcg5s else 0.0,
        "ndcg_5_ci95": [ci_lo, ci_hi],
        "ips_ndcg_5": round(statistics.mean(ips_ndcg5s), 4) if ips_ndcg5s else 0.0,
        "mrr": round(statistics.mean(mrrs), 4) if mrrs else 0.0,
        "precision_3": round(statistics.mean(p3s), 4) if p3s else 0.0,
        "top3_concentration": conc,
        "per_problem_ndcg5": per_prob,
        "slices": {k: round(statistics.mean(v), 4) for k, v in slice_ndcg5.items()},
    }


def evaluate_ranker(ranker: Ranker, test_rows: list[dict[str, Any]]) -> dict[str, Any]:
    X = np.array([r["features"] for r in test_rows], dtype=np.float64) if test_rows else np.zeros((0, 15))
    t0 = time.perf_counter()
    scores = ranker.score(X)
    total_ms = (time.perf_counter() - t0) * 1000.0
    lat_30 = round(total_ms * (30.0 / max(1, len(X))), 3) if len(X) > 0 else 0.0

    met = compute_group_metrics(test_rows, scores)
    base_scores = BaselineRanker().score(X) if len(X) > 0 else np.zeros(0)
    base_met = compute_group_metrics(test_rows, base_scores)

    # Paired comparison over problems
    deltas = []
    improved = tied = worsened = 0
    for pid, sc_cand in met["per_problem_ndcg5"].items():
        sc_base = base_met["per_problem_ndcg5"].get(pid, 0.0)
        d = sc_cand - sc_base
        deltas.append(d)
        if d > 1e-4:
            improved += 1
        elif d < -1e-4:
            worsened += 1
        else:
            tied += 1

    rng = random.Random(42)
    if deltas:
        b_d = sorted(statistics.mean([rng.choice(deltas) for _ in range(len(deltas))]) for _ in range(300))
        d_ci = [round(b_d[int(0.025 * len(b_d))], 4), round(b_d[int(0.975 * len(b_d))], 4)]
        mean_delta = round(statistics.mean(deltas), 4)
    else:
        d_ci, mean_delta = [0.0, 0.0], 0.0

    n_p = max(1, len(deltas))
    return {
        "model": ranker.name,
        "version": ranker.version,
        "ndcg_3": met["ndcg_3"],
        "ndcg_5": met["ndcg_5"],
        "ndcg_5_ci95": met["ndcg_5_ci95"],
        "ips_ndcg_5": met["ips_ndcg_5"],
        "mrr": met["mrr"],
        "precision_3": met["precision_3"],
        "paired_ndcg5_delta": mean_delta,
        "paired_ndcg5_delta_ci95": d_ci,
        "improved_share": round(improved / n_p, 4),
        "tied_share": round(tied / n_p, 4),
        "worsened_share": round(worsened / n_p, 4),
        "top3_concentration": met["top3_concentration"],
        "baseline_top3_concentration": base_met["top3_concentration"],
        "latency_30_cands_ms": lat_30,
        "slices": met["slices"],
        "baseline_slices": base_met["slices"],
    }
