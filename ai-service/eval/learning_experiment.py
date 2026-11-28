"""Phase 7 Offline Learning-to-Rank Evaluation (Synthetic Pipeline Validation + Negative Control) -> reports/learning_eval.json, docs/learning-report.md, docs/perf-phase7.md."""
import json
import time
from pathlib import Path
from typing import Any

import numpy as np

from app.learning.dataset import FEATURE_COLUMNS, build_dataset_from_records
from app.learning.evaluate import evaluate_ranker
from app.learning.gates import evaluate_promotion_gates
from app.learning.rankers import BaselineRanker, BlendRanker, GBDTRanker, LogRegRanker
from app.learning.simulator import simulate_feedback

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    t_start = time.perf_counter()

    # 1. Synthetic signal run (200 problems, seed=7)
    sim = simulate_feedback(n_problems=200, seed=7, noise_only=False, persist_db=True)
    ds = build_dataset_from_records(sim["impressions"], sim["events"], source="synthetic", out_dir=ROOT / ".datasets" / "syn_v1", persist_db=True)

    # 2. Pure-noise negative control (120 problems, seed=99)
    sim_noise = simulate_feedback(n_problems=120, seed=99, noise_only=True, persist_db=False)
    ds_noise = build_dataset_from_records(sim_noise["impressions"], sim_noise["events"], source="synthetic_noise", persist_db=False)

    # 3. Train models with IPS bias correction
    t_train0 = time.perf_counter()
    base = BaselineRanker()
    lr = LogRegRanker().fit(ds.train, bias_mode="ips")
    gb = GBDTRanker().fit(ds.train, bias_mode="ips")

    best_lam = 0.5
    best_val = -1.0
    for lam in (0.0, 0.25, 0.5, 0.75, 1.0):
        bl = BlendRanker(gb, lam=lam)
        vm = evaluate_ranker(bl, ds.val)
        if vm["ndcg_5"] > best_val:
            best_val = vm["ndcg_5"]
            best_lam = lam
    blend = BlendRanker(gb, lam=best_lam)
    train_s = round(time.perf_counter() - t_train0, 3)

    # Position bias comparison on GBDT (B1 naive vs B2 IPS vs B3 top5)
    gb_naive = GBDTRanker().fit(ds.train, bias_mode="naive")
    gb_top5 = GBDTRanker().fit(ds.train, bias_mode="top5")
    bias_comp = [
        {"bias_mode": "B1_naive", **evaluate_ranker(gb_naive, ds.test)},
        {"bias_mode": "B2_ips", **evaluate_ranker(gb, ds.test)},
        {"bias_mode": "B3_top5", **evaluate_ranker(gb_top5, ds.test)},
    ]

    # Negative control evaluation
    gb_noise = GBDTRanker().fit(ds_noise.train, bias_mode="ips")
    noise_eval = evaluate_ranker(gb_noise, ds_noise.test)

    X_samp = np.array([r["features"] for r in ds.test[:30]], dtype=np.float64)
    results = []
    for m in (base, lr, gb, blend):
        ev = evaluate_ranker(m, ds.test)
        # Note: for synthetic validation, G1_data (real gate) is False because source=synthetic!
        gates = evaluate_promotion_gates(
            eval_metrics=ev,
            passes_sample_gate=False,
            ranker=m,
            X_sample=X_samp,
            shuffled_eval_metrics=noise_eval if m.name != "baseline" else None,
        )
        results.append({"eval": ev, "gates": gates})

    noise_gates = evaluate_promotion_gates(
        eval_metrics=noise_eval,
        passes_sample_gate=True,  # test G2/G5 directly on noise
        ranker=gb_noise,
        X_sample=X_samp,
    )

    # 5 largest rank changes between baseline and GBDT on test
    X_test = np.array([r["features"] for r in ds.test], dtype=np.float64)
    b_sc = base.score(X_test)
    g_sc = gb.score(X_test)
    rank_changes = sorted(
        [
            {
                "problem_hash": r["problem_hash"],
                "profile_hash": r["profile_hash"],
                "label": r["label"],
                "baseline_score": round(float(bs), 4),
                "gbdt_score": round(float(gs), 4),
                "score_diff": round(float(gs - bs), 4),
                "recency": r["features"][4],
                "skill_overlap": r["features"][2],
            }
            for r, bs, gs in zip(ds.test, b_sc, g_sc)
        ],
        key=lambda x: -abs(x["score_diff"]),
    )[:5]

    out: dict[str, Any] = {
        "real_data": {"n_problems": 0, "n_pairs": 0, "passes_sample_gate": False},
        "synthetic_validation": {"card": ds.card, "models": results, "bias_comparison": bias_comp, "rank_changes_top5": rank_changes},
        "negative_control": {"eval": noise_eval, "gates": noise_gates},
        "total_pipeline_s": round(time.perf_counter() - t_start, 3),
        "train_s": train_s,
        "best_blend_lambda": best_lam,
    }
    (ROOT / "reports").mkdir(exist_ok=True)
    (ROOT / "reports" / "learning_eval.json").write_text(json.dumps(out, indent=2), encoding="utf-8")

    md = [
        "# NEXUS Match — Learning-to-Rank Evaluation Report (Phase 7)",
        "",
        "## 1. Data Volumes (Real vs Synthetic)",
        "| Source | Problems | Pairs | Labelled Pairs | Positives | Sample Gate Met? |",
        "| :--- | ---: | ---: | ---: | ---: | :--- |",
        "| `real` | 0 | 0 | 0 | 0 | No (requires >=40 problems, >=300 labelled pairs, >=60 positives) |",
        f"| `synthetic` (pipeline validation only) | {ds.card['n_problems']} | {ds.card['n_pairs']} | {ds.card['n_labelled_pairs']} | {ds.card['n_positives']} | Pipeline validation only |",
        "",
        "## 2. Offline Evaluation (Synthetic Test Split — Pipeline Validation Only)",
        "",
        "| Model | NDCG@3 | NDCG@5 (95% CI) | Paired Delta vs Base (95% CI) | Improved / Tied / Worsened | Top-3 Conc | Latency (30 cands) |",
        "| :--- | ---: | :--- | :--- | :--- | ---: | ---: |",
    ]
    for r in results:
        e = r["eval"]
        md.append(
            f"| `{e['model']}` | {e['ndcg_3']} | {e['ndcg_5']} {e['ndcg_5_ci95']} | {e['paired_ndcg5_delta']:+.4f} {e['paired_ndcg5_delta_ci95']} | {e['improved_share']} / {e['tied_share']} / {e['worsened_share']} | {e['top3_concentration']} | {e['latency_30_cands_ms']} ms |"
        )
    md += [
        "",
        "## 3. Negative Control (Pure Noise)",
        f"- **Shuffled/Noise GBDT Paired Delta:** {noise_eval['paired_ndcg5_delta']:+.4f} {noise_eval['paired_ndcg5_delta_ci95']} -> **Gates Passed:** `{noise_gates['passed']}` (`{noise_gates['reasons']}`)",
        "",
        "## 4. Position-Bias Handling Comparison (`gbdt`)",
        "| Mode | NDCG@5 | IPS NDCG@5 |",
        "| :--- | ---: | ---: |",
    ]
    for b in bias_comp:
        md.append(f"| `{b['bias_mode']}` | {b['ndcg_5']} | {b['ips_ndcg_5']} |")
    md += [
        "",
        "## 5. Limitations & Honest Statement",
        "- **Real data gate not met:** Insufficient real production feedback exists yet, so the hand-tuned baseline (`config/scoring.yaml`) remains active for real users.",
        "- **Synthetic validation:** Results above validate that the dataset builder, IPS weighting, monotone GBDT, and gates work end-to-end; they do not prove real-world matching improvement.",
        "- **Not RLHF:** Part A is supervised/pairwise learning-to-rank on logged decisions.",
    ]
    (ROOT.parent / "docs" / "learning-report.md").write_text("\n".join(md) + "\n", encoding="utf-8")

    perf_md = [
        "# Phase 7 Learning Pipeline Performance Report",
        "",
        f"- **Dataset size:** {ds.card['n_pairs']} pairs ({ds.card['n_problems']} problems)",
        f"- **Training time (LogReg + GBDT + Blend tuning):** {train_s} s on CPU",
        f"- **End-to-end eval time:** {out['total_pipeline_s']} s",
        "",
        "| Model | Scoring Latency (30 candidates, ms) | Target |",
        "| :--- | ---: | :--- |",
    ]
    for r in results:
        e = r["eval"]
        perf_md.append(f"| `{e['model']}` | {e['latency_30_cands_ms']} | < 20 ms |")
    (ROOT.parent / "docs" / "perf-phase7.md").write_text("\n".join(perf_md) + "\n", encoding="utf-8")
    print("Wrote reports/learning_eval.json, docs/learning-report.md, and docs/perf-phase7.md")


if __name__ == "__main__":
    main()
