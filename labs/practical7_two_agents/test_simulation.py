from pathlib import Path

from labs.practical7_two_agents.simulation import generate_scenario, run_50_scenarios, run_contract_net


def test_contract_net_respects_capacity_and_produces_outputs(tmp_path: Path):
    tasks, agents = generate_scenario(42, n_tasks=10)
    res, log = run_contract_net(tasks, agents)
    assert res["makespan"] <= 20
    assert all(ag.current_load <= ag.capacity for ag in agents)
    assert len(log) > 0

    summary = run_50_scenarios(tmp_path)
    assert (tmp_path / "gantt_scenario0.png").exists()
    assert (tmp_path / "comparison_imbalance.png").exists()
    assert summary["contract_net"]["mean_imbalance"] <= summary["random"]["mean_imbalance"] + 2.0
