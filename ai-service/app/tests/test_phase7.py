import numpy as np
import pytest

from app.learning.dataset import FEATURE_COLUMNS, assert_no_forbidden_features, build_dataset_from_records
from app.learning.evaluate import evaluate_ranker
from app.learning.gates import check_monotone_perturbation, evaluate_promotion_gates
from app.learning.labels import build_labels
from app.learning.rankers import BlendRanker, GBDTRanker, LogRegRanker, Ranker
from app.learning.reward_lite import PreferenceRewardModel
from app.learning.simulator import simulate_feedback


def test_label_derivation_precedence_and_excluded_reasons():
    evs = [
        {"problem_id": "p1", "profile_id": "c1", "event_type": "impression", "created_at": "2026-01-01T00:00:00Z"},
        {"problem_id": "p1", "profile_id": "c1", "event_type": "accepted", "created_at": "2026-01-01T00:01:00Z"},
        # Unavailable reason must be excluded from relevance negative
        {"problem_id": "p1", "profile_id": "c2", "event_type": "rejected", "reason": "unavailable", "created_at": "2026-01-01T00:02:00Z"},
        {"problem_id": "p1", "profile_id": "c3", "event_type": "rejected", "reason": "wrong domain", "created_at": "2026-01-01T00:02:00Z"},
        {"problem_id": "p1", "profile_id": "c4", "event_type": "explanation_rating_up", "created_at": "2026-01-01T00:02:00Z"},
    ]
    lbls = build_labels(evs)
    assert lbls[("p1", "c1")].raw_label == 2
    assert ("p1", "c2") not in lbls
    assert lbls[("p1", "c3")].raw_label == -1
    assert ("p1", "c4") not in lbls


def test_dataset_as_of_time_leakage_and_forbidden_features():
    assert_no_forbidden_features(FEATURE_COLUMNS)
    with pytest.raises(ValueError):
        assert_no_forbidden_features(["relevance", "institution_name"])

    sim = simulate_feedback(n_problems=20, seed=3, persist_db=False)
    ds = build_dataset_from_records(sim["impressions"], sim["events"], source="synthetic", persist_db=False)
    # No problem spans across train/val/test
    tr_p = {r["problem_id"] for r in ds.train}
    va_p = {r["problem_id"] for r in ds.val}
    te_p = {r["problem_id"] for r in ds.test}
    assert not (tr_p & va_p) and not (tr_p & te_p) and not (va_p & te_p)


def test_models_monotone_checksum_and_gates(tmp_path):
    sim = simulate_feedback(n_problems=60, seed=7, persist_db=False)
    ds = build_dataset_from_records(sim["impressions"], sim["events"], source="synthetic", persist_db=False)

    gb = GBDTRanker().fit(ds.train, bias_mode="ips")
    lr = LogRegRanker().fit(ds.train, bias_mode="ips")
    bl = BlendRanker(gb, lam=0.5)

    X_test = np.array([r["features"] for r in ds.test], dtype=np.float64)
    assert check_monotone_perturbation(gb, X_test)
    assert lr.coef_ is not None and lr.coef_[0] >= 0 and lr.coef_[2] >= 0
    assert len(bl.score(X_test)) == len(X_test)

    # Save & checksum load
    gb.save(tmp_path)
    loaded = Ranker.load(tmp_path, "gbdt")
    assert np.allclose(gb.score(X_test), loaded.score(X_test))

    # Gate checks: good model passes G2-G5 when sample_gate=True, noise fails G2
    ev = evaluate_ranker(gb, ds.test)
    gates_ok = evaluate_promotion_gates(eval_metrics=ev, passes_sample_gate=True, ranker=gb, X_sample=X_test)
    assert gates_ok["gates"]["G4_safety"] is True

    sim_noise = simulate_feedback(n_problems=60, seed=99, noise_only=True, persist_db=False)
    ds_noise = build_dataset_from_records(sim_noise["impressions"], sim_noise["events"], source="synthetic", persist_db=False)
    gb_n = GBDTRanker().fit(ds_noise.train, bias_mode="ips")
    ev_n = evaluate_ranker(gb_n, ds_noise.test)
    gates_n = evaluate_promotion_gates(eval_metrics=ev_n, passes_sample_gate=True, ranker=gb_n, X_sample=X_test)
    assert gates_n["passed"] is False


def test_reward_model_lite_pairwise_fit():
    good = {"fit_summary": "Verified 2023 work in 12 clinics.", "claims": [{"strength": "strong", "evidence_ids": ["E1", "E2"]}, {"strength": "strong", "evidence_ids": ["E3"]}], "gaps": ["none"]}
    weak = {"fit_summary": "Some work.", "claims": [{"strength": "weak", "evidence_ids": ["E1"]}], "gaps": []}
    rm = PreferenceRewardModel()
    acc = rm.fit([(good, weak)] * 6)
    assert acc >= 0.8
    assert rm.score(good) > rm.score(weak)
    assert rm.best_of_n([weak, good]) == good
