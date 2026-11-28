from __future__ import annotations

import math
import random
import statistics
from typing import Sequence


# ---------------------------------------------------------------------------
# Ranking & Retrieval Metrics (from scratch)
# ---------------------------------------------------------------------------

def precision_at_k(ranked_ids: Sequence[str], relevant: dict[str, int] | set[str], k: int) -> float:
    if k <= 0:
        return 0.0
    rel_set = {pid for pid, g in relevant.items() if g > 0} if isinstance(relevant, dict) else relevant
    hits = sum(1 for pid in ranked_ids[:k] if pid in rel_set)
    return hits / float(k)


def recall_at_k(ranked_ids: Sequence[str], relevant: dict[str, int] | set[str], k: int) -> float:
    rel_set = {pid for pid, g in relevant.items() if g > 0} if isinstance(relevant, dict) else relevant
    if not rel_set:
        return 0.0
    hits = sum(1 for pid in ranked_ids[:k] if pid in rel_set)
    return hits / float(len(rel_set))


def hit_rate_at_k(ranked_ids: Sequence[str], relevant: dict[str, int] | set[str], k: int) -> float:
    rel_set = {pid for pid, g in relevant.items() if g > 0} if isinstance(relevant, dict) else relevant
    return 1.0 if any(pid in rel_set for pid in ranked_ids[:k]) else 0.0


def mrr(ranked_ids: Sequence[str], relevant: dict[str, int] | set[str]) -> float:
    rel_set = {pid for pid, g in relevant.items() if g > 0} if isinstance(relevant, dict) else relevant
    for idx, pid in enumerate(ranked_ids):
        if pid in rel_set:
            return 1.0 / float(idx + 1)
    return 0.0


def average_precision(ranked_ids: Sequence[str], relevant: dict[str, int] | set[str]) -> float:
    rel_set = {pid for pid, g in relevant.items() if g > 0} if isinstance(relevant, dict) else relevant
    if not rel_set:
        return 0.0
    hits = 0
    prec_sum = 0.0
    for idx, pid in enumerate(ranked_ids):
        if pid in rel_set:
            hits += 1
            prec_sum += hits / float(idx + 1)
    return prec_sum / float(len(rel_set))


def ndcg_at_k(ranked_ids: Sequence[str], relevant: dict[str, int], k: int) -> float:
    dcg = sum(((2.0 ** relevant.get(pid, 0)) - 1.0) / math.log2(i + 2) for i, pid in enumerate(ranked_ids[:k]))
    ideal_gains = sorted((g for g in relevant.values() if g > 0), reverse=True)[:k]
    idcg = sum(((2.0 ** g) - 1.0) / math.log2(i + 2) for i, g in enumerate(ideal_gains))
    return dcg / idcg if idcg > 0 else 0.0


# ---------------------------------------------------------------------------
# Classification, Calibration & Curve Metrics (from scratch)
# ---------------------------------------------------------------------------

def confusion_matrix(y_true: Sequence[int], y_pred: Sequence[int]) -> dict[str, int]:
    tp = fp = fn = tn = 0
    for yt, yp in zip(y_true, y_pred):
        if yt == 1 and yp == 1:
            tp += 1
        elif yt == 0 and yp == 1:
            fp += 1
        elif yt == 1 and yp == 0:
            fn += 1
        else:
            tn += 1
    return {"tp": tp, "fp": fp, "fn": fn, "tn": tn}


def classification_metrics(y_true: Sequence[int], y_pred: Sequence[int]) -> dict[str, float]:
    cm = confusion_matrix(y_true, y_pred)
    tp, fp, fn, tn = cm["tp"], cm["fp"], cm["fn"], cm["tn"]
    prec = tp / float(tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / float(tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2.0 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
    acc = (tp + tn) / float(max(1, tp + fp + fn + tn))
    fpr = fp / float(fp + tn) if (fp + tn) > 0 else 0.0
    fnr = fn / float(fn + tp) if (fn + tp) > 0 else 0.0
    return {
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1": round(f1, 4),
        "accuracy": round(acc, 4),
        "fpr": round(fpr, 4),
        "fnr": round(fnr, 4),
    }


def auroc(y_true: Sequence[int], y_scores: Sequence[float]) -> float:
    pos = [s for y, s in zip(y_true, y_scores) if y == 1]
    neg = [s for y, s in zip(y_true, y_scores) if y == 0]
    if not pos or not neg:
        return 0.5
    wins = 0.0
    for ps in pos:
        for ns in neg:
            if ps > ns:
                wins += 1.0
            elif ps == ns:
                wins += 0.5
    return round(wins / float(len(pos) * len(neg)), 4)


# ---------------------------------------------------------------------------
# Agreement & Statistical Significance (from scratch)
# ---------------------------------------------------------------------------

def percent_agreement(a: Sequence[int | str], b: Sequence[int | str]) -> float:
    if not a:
        return 0.0
    return round(sum(1 for x, y in zip(a, b) if x == y) / float(len(a)), 4)


def cohens_kappa(a: Sequence[int | str], b: Sequence[int | str]) -> float:
    if not a or len(a) != len(b):
        return 0.0
    n = len(a)
    labels = sorted(set(a) | set(b), key=str)
    po = sum(1 for x, y in zip(a, b) if x == y) / float(n)
    pe = sum((a.count(lbl) / float(n)) * (b.count(lbl) / float(n)) for lbl in labels)
    if pe >= 1.0 - 1e-12:
        return 1.0 if po >= 1.0 - 1e-12 else 0.0
    return round((po - pe) / (1.0 - pe), 4)


def weighted_kappa(a: Sequence[int], b: Sequence[int]) -> float:
    """Quadratic weighted Cohen's kappa for graded labels."""
    if not a or len(a) != len(b):
        return 0.0
    n = len(a)
    lo = min(min(a), min(b))
    hi = max(max(a), max(b))
    k_span = max(1, hi - lo)
    num = 0.0
    den = 0.0
    for i in range(lo, hi + 1):
        for j in range(lo, hi + 1):
            w_ij = ((i - j) / float(k_span)) ** 2
            obs_ij = sum(1 for x, y in zip(a, b) if x == i and y == j) / float(n)
            exp_ij = (sum(1 for x in a if x == i) / float(n)) * (sum(1 for y in b if y == j) / float(n))
            num += w_ij * obs_ij
            den += w_ij * exp_ij
    return round(1.0 - (num / den), 4) if den > 1e-12 else 1.0


def bootstrap_ci(values: Sequence[float], *, n_resamples: int = 1000, seed: int = 42) -> tuple[float, float]:
    if not values:
        return (0.0, 0.0)
    rng = random.Random(seed)
    n = len(values)
    means = sorted(statistics.mean(rng.choice(values) for _ in range(n)) for _ in range(n_resamples))
    return (round(means[int(0.025 * n_resamples)], 4), round(means[int(0.975 * n_resamples)], 4))


def paired_bootstrap_ci(
    sys_a: Sequence[float],
    sys_b: Sequence[float],
    *,
    n_resamples: int = 1000,
    seed: int = 42,
) -> tuple[float, tuple[float, float]]:
    diffs = [a - b for a, b in zip(sys_a, sys_b)]
    if not diffs:
        return (0.0, (0.0, 0.0))
    return (round(statistics.mean(diffs), 4), bootstrap_ci(diffs, n_resamples=n_resamples, seed=seed))


def mcnemar_test(pred_a_correct: Sequence[bool], pred_b_correct: Sequence[bool]) -> dict[str, float]:
    """McNemar's test with continuity correction (chi-square statistic & approximate p-value)."""
    b = sum(1 for a, c in zip(pred_a_correct, pred_b_correct) if a and not c)
    c = sum(1 for a, d in zip(pred_a_correct, pred_b_correct) if not a and d)
    if b + c == 0:
        return {"b": 0, "c": 0, "chi2": 0.0, "p_approx": 1.0}
    chi2 = ((abs(b - c) - 1.0) ** 2) / float(b + c)
    # 1-df chi2 survival function erfc(sqrt(chi2 / 2))
    p_val = math.erfc(math.sqrt(chi2 / 2.0))
    return {"b": float(b), "c": float(c), "chi2": round(chi2, 4), "p_approx": round(p_val, 6)}


def latency_percentiles(vals_ms: Sequence[float]) -> dict[str, float]:
    if not vals_ms:
        return {"p50": 0.0, "p95": 0.0, "p99": 0.0}
    s = sorted(vals_ms)
    n = len(s)
    return {
        "p50": round(statistics.median(s), 2),
        "p95": round(s[min(n - 1, int(0.95 * n))], 2),
        "p99": round(s[min(n - 1, int(0.99 * n))], 2),
    }
