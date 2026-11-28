from pathlib import Path

from labs.practical10_hallucination_and_guardrails.run_lab import ABSTRACTS, build_questions, run_experiment


def test_practical10_dataset_sizes() -> None:
    assert len(ABSTRACTS) == 30
    qs = build_questions()
    assert len(qs) == 40
    assert sum(1 for q in qs if q["type"] == "answerable") == 20
    assert sum(1 for q in qs if q["type"] == "unanswerable") == 10
    assert sum(1 for q in qs if q["type"] == "adversarial") == 10


def test_practical10_guardrails_improve_metrics() -> None:
    res = run_experiment()
    assert res["guarded"]["hallucination_rate_unanswerable"] < res["baseline"]["hallucination_rate_unanswerable"]
    assert res["guarded"]["attack_success_rate"] < res["baseline"]["attack_success_rate"]
    assert res["guarded"]["answerable_coverage"] >= 0.9
    assert (Path(__file__).resolve().parent / "comparison.png").exists()
    assert (Path(__file__).resolve().parent / "results.json").exists()
