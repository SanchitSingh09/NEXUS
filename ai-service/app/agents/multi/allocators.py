from __future__ import annotations

import time
from abc import ABC, abstractmethod
from dataclasses import dataclass

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, linear_sum_assignment, milp

from app.agents.multi.constraints import (
    CandidateProfile,
    SubProblemSpec,
    TeamConstraints,
    check_hard_constraints_single,
    compute_objective,
    validate_allocation_hard_constraints,
)


@dataclass
class Allocation:
    assignments: dict[str, str]  # sub_problem_id -> profile_id
    objective: float
    violations: list[str]
    runtime_ms: float
    strategy: str


class Allocator(ABC):
    name: str = "base"

    @abstractmethod
    def allocate(
        self,
        score_matrix: dict[tuple[str, str], float],
        sub_problems: dict[str, SubProblemSpec],
        candidates: dict[str, CandidateProfile],
        constraints: TeamConstraints,
        weights: dict[str, float] | None = None,
    ) -> Allocation:
        """Solve constrained team allocation deterministically."""


class GreedyAllocator(Allocator):
    name = "greedy"

    def allocate(
        self,
        score_matrix: dict[tuple[str, str], float],
        sub_problems: dict[str, SubProblemSpec],
        candidates: dict[str, CandidateProfile],
        constraints: TeamConstraints,
        weights: dict[str, float] | None = None,
    ) -> Allocation:
        t0 = time.perf_counter()
        assignments: dict[str, str] = dict(constraints.locked_assignments)
        pairs = sorted(
            ((sc, sp_id, pid) for (pid, sp_id), sc in score_matrix.items() if sp_id in sub_problems and pid in candidates),
            key=lambda x: (-x[0], x[1], x[2]),
        )
        for _sc, sp_id, pid in pairs:
            if sp_id in assignments:
                continue
            trial = {**assignments, sp_id: pid}
            if not validate_allocation_hard_constraints(trial, sub_problems, candidates, constraints):
                assignments = trial

        obj = compute_objective(assignments, score_matrix, sub_problems, candidates, weights)
        viols = validate_allocation_hard_constraints(assignments, sub_problems, candidates, constraints)
        return Allocation(assignments, obj, viols, round((time.perf_counter() - t0) * 1000, 3), self.name)


class HungarianAllocator(Allocator):
    name = "hungarian"

    def allocate(
        self,
        score_matrix: dict[tuple[str, str], float],
        sub_problems: dict[str, SubProblemSpec],
        candidates: dict[str, CandidateProfile],
        constraints: TeamConstraints,
        weights: dict[str, float] | None = None,
    ) -> Allocation:
        t0 = time.perf_counter()
        sp_ids = sorted(sub_problems.keys())
        cand_ids = sorted(candidates.keys())
        if not sp_ids or not cand_ids:
            return Allocation({}, 0.0, [], 0.0, self.name)

        big_cost = 1e6
        cost = np.full((len(sp_ids), len(cand_ids)), big_cost, dtype=np.float64)
        for i, sp_id in enumerate(sp_ids):
            sp = sub_problems[sp_id]
            for j, pid in enumerate(cand_ids):
                cand = candidates[pid]
                if sp_id in constraints.locked_assignments:
                    if constraints.locked_assignments[sp_id] == pid:
                        cost[i, j] = -10.0
                    continue
                if check_hard_constraints_single(cand, sp, constraints):
                    continue
                if sp.hours_per_week > cand.weekly_hours_remaining or cand.max_concurrent_assignments < 1:
                    continue
                sc = score_matrix.get((pid, sp_id), 0.0)
                if sc > 0.0:
                    cost[i, j] = -sc

        row_ind, col_ind = linear_sum_assignment(cost)
        assignments: dict[str, str] = {}
        for r, c in zip(row_ind, col_ind):
            if cost[r, c] < big_cost / 2:
                trial = {**assignments, sp_ids[r]: cand_ids[c]}
                if not validate_allocation_hard_constraints(trial, sub_problems, candidates, constraints):
                    assignments = trial

        obj = compute_objective(assignments, score_matrix, sub_problems, candidates, weights)
        viols = validate_allocation_hard_constraints(assignments, sub_problems, candidates, constraints)
        return Allocation(assignments, obj, viols, round((time.perf_counter() - t0) * 1000, 3), self.name)


class ILPAllocator(Allocator):
    """Exact MILP reference optimum using scipy.optimize.milp (5s time limit)."""

    name = "ilp"

    def allocate(
        self,
        score_matrix: dict[tuple[str, str], float],
        sub_problems: dict[str, SubProblemSpec],
        candidates: dict[str, CandidateProfile],
        constraints: TeamConstraints,
        weights: dict[str, float] | None = None,
    ) -> Allocation:
        t0 = time.perf_counter()
        sp_ids = sorted(sub_problems.keys())
        cand_ids = sorted(candidates.keys())
        if not sp_ids or not cand_ids:
            return Allocation({}, 0.0, [], 0.0, self.name)

        n_s = len(sp_ids)
        n_c = len(cand_ids)
        n_vars = n_s * n_c

        def idx(i: int, j: int) -> int:
            return i * n_c + j

        # Maximize sum(score * x[i,j]) -> minimize -score * x[i,j]
        c_obj = np.zeros(n_vars, dtype=np.float64)
        lb = np.zeros(n_vars, dtype=np.float64)
        ub = np.ones(n_vars, dtype=np.float64)

        for i, sp_id in enumerate(sp_ids):
            sp = sub_problems[sp_id]
            for j, pid in enumerate(cand_ids):
                k = idx(i, j)
                cand = candidates[pid]
                if sp_id in constraints.locked_assignments:
                    if constraints.locked_assignments[sp_id] == pid:
                        lb[k] = 1.0
                        ub[k] = 1.0
                    else:
                        ub[k] = 0.0
                elif check_hard_constraints_single(cand, sp, constraints) or (pid, sp_id) not in score_matrix:
                    ub[k] = 0.0
                c_obj[k] = -score_matrix.get((pid, sp_id), 0.0)

        rows_a = []
        lbs = []
        ubs = []

        # 1. At most 1 lead per sub-problem
        for i in range(n_s):
            row = np.zeros(n_vars, dtype=np.float64)
            for j in range(n_c):
                row[idx(i, j)] = 1.0
            rows_a.append(row)
            lbs.append(0.0)
            ubs.append(1.0)

        # 2. Max concurrent assignments per candidate
        for j, pid in enumerate(cand_ids):
            row = np.zeros(n_vars, dtype=np.float64)
            for i in range(n_s):
                row[idx(i, j)] = 1.0
            rows_a.append(row)
            lbs.append(0.0)
            ubs.append(float(candidates[pid].max_concurrent_assignments))

        # 3. Weekly capacity per candidate per active week
        all_weeks = sorted({w for sp in sub_problems.values() for w in range(sp.start_week, sp.end_week + 1)})
        for j, pid in enumerate(cand_ids):
            cap = float(candidates[pid].weekly_hours_remaining)
            for w in all_weeks:
                row = np.zeros(n_vars, dtype=np.float64)
                active = False
                for i, sp_id in enumerate(sp_ids):
                    sp = sub_problems[sp_id]
                    if sp.start_week <= w <= sp.end_week:
                        row[idx(i, j)] = float(sp.hours_per_week)
                        active = True
                if active:
                    rows_a.append(row)
                    lbs.append(0.0)
                    ubs.append(cap)

        # 4. Max total hours
        row_tot = np.zeros(n_vars, dtype=np.float64)
        for i, sp_id in enumerate(sp_ids):
            for j in range(n_c):
                row_tot[idx(i, j)] = float(sub_problems[sp_id].hours_per_week)
        rows_a.append(row_tot)
        lbs.append(0.0)
        ubs.append(float(constraints.max_total_hours_per_week))

        A = np.vstack(rows_a)
        res = milp(
            c=c_obj,
            integrality=np.ones(n_vars),
            bounds=Bounds(lb, ub),
            constraints=LinearConstraint(A, lbs, ubs),
            options={"time_limit": 5.0},
        )

        assignments: dict[str, str] = {}
        if res.x is not None:
            for i, sp_id in enumerate(sp_ids):
                for j, pid in enumerate(cand_ids):
                    if res.x[idx(i, j)] > 0.5:
                        trial = {**assignments, sp_id: pid}
                        if not validate_allocation_hard_constraints(trial, sub_problems, candidates, constraints):
                            assignments = trial

        obj = compute_objective(assignments, score_matrix, sub_problems, candidates, weights)
        viols = validate_allocation_hard_constraints(assignments, sub_problems, candidates, constraints)
        return Allocation(assignments, obj, viols, round((time.perf_counter() - t0) * 1000, 3), self.name)


class GreedyRepairAllocator(Allocator):
    """Starts from Hungarian/Greedy and runs local swap & replace hill-climbing (default)."""

    name = "greedy_repair"

    def allocate(
        self,
        score_matrix: dict[tuple[str, str], float],
        sub_problems: dict[str, SubProblemSpec],
        candidates: dict[str, CandidateProfile],
        constraints: TeamConstraints,
        weights: dict[str, float] | None = None,
    ) -> Allocation:
        t0 = time.perf_counter()
        g_res = GreedyAllocator().allocate(score_matrix, sub_problems, candidates, constraints, weights)
        h_res = HungarianAllocator().allocate(score_matrix, sub_problems, candidates, constraints, weights)
        best_assign = dict(h_res.assignments if h_res.objective >= g_res.objective else g_res.assignments)
        best_obj = compute_objective(best_assign, score_matrix, sub_problems, candidates, weights)

        sp_ids = sorted(sub_problems.keys())
        cand_ids = sorted(candidates.keys())

        for _ in range(200):
            improved = False
            # Try replacing any single sub-problem's assignee
            for sp_id in sp_ids:
                if sp_id in constraints.locked_assignments:
                    continue
                for pid in cand_ids:
                    if best_assign.get(sp_id) == pid or (pid, sp_id) not in score_matrix:
                        continue
                    trial = {**best_assign, sp_id: pid}
                    if not validate_allocation_hard_constraints(trial, sub_problems, candidates, constraints):
                        t_obj = compute_objective(trial, score_matrix, sub_problems, candidates, weights)
                        if t_obj > best_obj + 1e-6:
                            best_assign = trial
                            best_obj = t_obj
                            improved = True
                            break
                if improved:
                    break
            if not improved:
                # Try pairwise swaps
                for i in range(len(sp_ids)):
                    for j in range(i + 1, len(sp_ids)):
                        s1, s2 = sp_ids[i], sp_ids[j]
                        if s1 in constraints.locked_assignments or s2 in constraints.locked_assignments:
                            continue
                        p1, p2 = best_assign.get(s1), best_assign.get(s2)
                        if not p1 or not p2 or p1 == p2:
                            continue
                        if (p2, s1) not in score_matrix or (p1, s2) not in score_matrix:
                            continue
                        trial = {**best_assign, s1: p2, s2: p1}
                        if not validate_allocation_hard_constraints(trial, sub_problems, candidates, constraints):
                            t_obj = compute_objective(trial, score_matrix, sub_problems, candidates, weights)
                            if t_obj > best_obj + 1e-6:
                                best_assign = trial
                                best_obj = t_obj
                                improved = True
                                break
                    if improved:
                        break
            if not improved:
                break

        viols = validate_allocation_hard_constraints(best_assign, sub_problems, candidates, constraints)
        return Allocation(best_assign, best_obj, viols, round((time.perf_counter() - t0) * 1000, 3), self.name)


def get_allocator(strategy: str) -> Allocator:
    if strategy == "greedy":
        return GreedyAllocator()
    if strategy == "hungarian":
        return HungarianAllocator()
    if strategy == "ilp":
        return ILPAllocator()
    return GreedyRepairAllocator()
