"""Practical 7 (CSE473): Standalone Two-Agent Collaborative Task Allocation Simulation.

Compares Contract-Net bidding+allocation vs Random vs First-Come-First-Served (FCFS)
across 50 randomised scenarios and generates Gantt + comparison plots.
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt


@dataclass
class TaskItem:
    id: str
    required_skill: str
    duration: int
    priority: int


@dataclass
class SimAgent:
    id: str
    skills: set[str]
    capacity: int
    current_load: int = 0
    schedule: list[tuple[str, int, int]] = field(default_factory=list)  # (task_id, start, end)

    def bid_score(self, task: TaskItem) -> float | None:
        if self.current_load + task.duration > self.capacity:
            return None
        skill_match = 1.0 if task.required_skill in self.skills else 0.25
        load_penalty = self.current_load / max(1, self.capacity)
        return round(skill_match * task.priority - 0.5 * load_penalty, 4)


def generate_scenario(seed: int, n_tasks: int = 10) -> tuple[list[TaskItem], list[SimAgent]]:
    rng = random.Random(seed)
    skills_pool = ["hydrology", "solar", "ml", "field_ops", "policy"]
    tasks = [
        TaskItem(
            id=f"T{i+1}",
            required_skill=rng.choice(skills_pool),
            duration=rng.randint(1, 4),
            priority=rng.randint(1, 3),
        )
        for i in range(n_tasks)
    ]
    agents = [
        SimAgent(id="Agent_A", skills={"hydrology", "ml", "policy"}, capacity=20),
        SimAgent(id="Agent_B", skills={"solar", "field_ops", "hydrology"}, capacity=20),
    ]
    return tasks, agents


def run_contract_net(tasks: list[TaskItem], agents: list[SimAgent]) -> tuple[dict[str, float], list[str]]:
    seq_log: list[str] = []
    conflicts = 0
    for t in sorted(tasks, key=lambda x: -x.priority):
        bids: list[tuple[float, SimAgent]] = []
        for ag in agents:
            sc = ag.bid_score(t)
            if sc is not None:
                bids.append((sc, ag))
                seq_log.append(f"Bid({ag.id} -> {t.id}, score={sc})")
        if len(bids) > 1 and abs(bids[0][0] - bids[1][0]) < 0.2:
            conflicts += 1
        if bids:
            bids.sort(key=lambda x: (-x[0], x[1].current_load, x[1].id))
            winner = bids[0][1]
            start = winner.current_load
            end = start + t.duration
            winner.current_load = end
            winner.schedule.append((t.id, start, end))
            seq_log.append(f"Assignment({t.id} -> {winner.id}, [{start},{end}])")
    makespan = max((ag.current_load for ag in agents), default=0)
    imbalance = abs(agents[0].current_load - agents[1].current_load)
    return {"makespan": float(makespan), "imbalance": float(imbalance), "conflicts": float(conflicts)}, seq_log


def run_fcfs(tasks: list[TaskItem], agents: list[SimAgent]) -> dict[str, float]:
    idx = 0
    for t in tasks:
        ag = agents[idx % len(agents)]
        if ag.current_load + t.duration <= ag.capacity:
            ag.schedule.append((t.id, ag.current_load, ag.current_load + t.duration))
            ag.current_load += t.duration
        idx += 1
    return {
        "makespan": float(max(ag.current_load for ag in agents)),
        "imbalance": float(abs(agents[0].current_load - agents[1].current_load)),
    }


def run_random(tasks: list[TaskItem], agents: list[SimAgent], seed: int) -> dict[str, float]:
    rng = random.Random(seed)
    for t in tasks:
        eligible = [ag for ag in agents if ag.current_load + t.duration <= ag.capacity]
        if eligible:
            ag = rng.choice(eligible)
            ag.schedule.append((t.id, ag.current_load, ag.current_load + t.duration))
            ag.current_load += t.duration
    return {
        "makespan": float(max(ag.current_load for ag in agents)),
        "imbalance": float(abs(agents[0].current_load - agents[1].current_load)),
    }


def run_50_scenarios(out_dir: Path) -> dict[str, dict[str, float]]:
    out_dir.mkdir(parents=True, exist_ok=True)
    cn_mk, fc_mk, rd_mk = [], [], []
    cn_imb, fc_imb, rd_imb = [], [], []
    sample_agents: list[SimAgent] = []
    sample_log: list[str] = []

    for s in range(50):
        t1, a1 = generate_scenario(s)
        res_cn, log = run_contract_net(t1, a1)
        cn_mk.append(res_cn["makespan"])
        cn_imb.append(res_cn["imbalance"])
        if s == 0:
            sample_agents = a1
            sample_log = log

        t2, a2 = generate_scenario(s)
        res_fc = run_fcfs(t2, a2)
        fc_mk.append(res_fc["makespan"])
        fc_imb.append(res_fc["imbalance"])

        t3, a3 = generate_scenario(s)
        res_rd = run_random(t3, a3, seed=s)
        rd_mk.append(res_rd["makespan"])
        rd_imb.append(res_rd["imbalance"])

    # Plot 1: Gantt chart for scenario 0
    fig, ax = plt.subplots(figsize=(8, 3))
    for y_idx, ag in enumerate(sample_agents):
        for tid, st, en in ag.schedule:
            ax.barh(y_idx, en - st, left=st, height=0.5, edgecolor="black")
            ax.text(st + (en - st) / 2, y_idx, tid, va="center", ha="center", color="white", fontsize=8)
    ax.set_yticks([0, 1])
    ax.set_yticklabels([ag.id for ag in sample_agents])
    ax.set_xlabel("Time Units")
    ax.set_title("Practical 7: Contract-Net Schedule (Scenario 0)")
    fig.tight_layout()
    fig.savefig(out_dir / "gantt_scenario0.png")
    plt.close(fig)

    # Plot 2: Comparison bar chart
    fig2, ax2 = plt.subplots(figsize=(6, 4))
    methods = ["Contract-Net", "FCFS", "Random"]
    avg_imb = [sum(cn_imb) / 50, sum(fc_imb) / 50, sum(rd_imb) / 50]
    ax2.bar(methods, avg_imb, color=["#4f46e5", "#64748b", "#94a3b8"])
    ax2.set_ylabel("Mean Load Imbalance")
    ax2.set_title("Load Imbalance Across 50 Randomised Scenarios")
    fig2.tight_layout()
    fig2.savefig(out_dir / "comparison_imbalance.png")
    plt.close(fig2)

    (out_dir / "message_sequence_scenario0.txt").write_text("\n".join(sample_log) + "\n", encoding="utf-8")

    return {
        "contract_net": {"mean_makespan": round(sum(cn_mk) / 50, 2), "mean_imbalance": round(sum(cn_imb) / 50, 2)},
        "fcfs": {"mean_makespan": round(sum(fc_mk) / 50, 2), "mean_imbalance": round(sum(fc_imb) / 50, 2)},
        "random": {"mean_makespan": round(sum(rd_mk) / 50, 2), "mean_imbalance": round(sum(rd_imb) / 50, 2)},
    }


if __name__ == "__main__":
    summary = run_50_scenarios(Path(__file__).resolve().parent / "outputs")
    print("Practical 7 Summary (50 scenarios):", summary)
