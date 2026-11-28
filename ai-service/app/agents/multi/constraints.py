from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

from app.scoring.final_score import FORBIDDEN_SCORING_FEATURES

DEFAULT_TEAM_WEIGHTS: dict[str, float] = {
    "score_sum": 1.00,
    "skill_coverage_bonus": 0.25,
    "cross_sector_bonus": 0.15,
    "concentration_penalty": 0.10,
    "low_evidence_penalty": 0.10,
    "continuity_bonus": 0.08,
    "spread_load_penalty": 0.05,
}


def load_team_weights(path: str | Path | None = None) -> tuple[str, dict[str, float]]:
    if path is None:
        return "v1.0", dict(DEFAULT_TEAM_WEIGHTS)
    p = Path(path)
    if not p.exists():
        return "v1.0", dict(DEFAULT_TEAM_WEIGHTS)
    data = yaml.safe_load(p.read_text(encoding="utf-8")) or {}
    weights = {k: float(v) for k, v in (data.get("weights") or DEFAULT_TEAM_WEIGHTS).items()}
    for k in weights:
        if k in FORBIDDEN_SCORING_FEATURES:
            raise ValueError(f"Forbidden feature in team_scoring.yaml: {k}")
    return str(data.get("version", "v1.0")), weights


@dataclass
class CandidateProfile:
    profile_id: str
    profile_type: str  # researcher | expert
    user_id: str = ""
    discoverable: bool = True
    deleted: bool = False
    availability: str = "open"
    weekly_hours_remaining: int = 16
    max_concurrent_assignments: int = 2
    available_from_week: int = 1
    skills: set[str] = field(default_factory=set)
    languages: set[str] = field(default_factory=set)
    low_evidence: bool = False
    prior_proposal_rate: float = 0.0


@dataclass
class SubProblemSpec:
    id: str
    label: str
    required_skills: set[str] = field(default_factory=set)
    hours_per_week: int = 8
    start_week: int = 1
    end_week: int = 4
    priority: int = 1
    depends_on: list[str] = field(default_factory=list)
    required_role: str | None = None


@dataclass
class TeamConstraints:
    problem_submitter_id: str = ""
    excluded_profile_ids: set[str] = field(default_factory=set)
    coi_user_ids: set[str] = field(default_factory=set)
    required_languages: set[str] = field(default_factory=set)
    max_team_size: int = 6
    max_total_hours_per_week: int = 60
    deadline_week: int = 52
    week_slack: int = 1
    locked_assignments: dict[str, str] = field(default_factory=dict)  # sub_problem_id -> profile_id


def check_hard_constraints_single(
    cand: CandidateProfile,
    sp: SubProblemSpec,
    cons: TeamConstraints,
) -> list[str]:
    """Check H1, H4, H5, H6 for assigning candidate `cand` to sub-problem `sp`."""
    violations: list[str] = []
    # H1: discoverable, not deleted, availability != closed
    if not cand.discoverable or cand.deleted or cand.availability == "closed":
        violations.append("H1_unavailable_or_hidden")
    # H4: time feasibility
    if cand.available_from_week > sp.start_week + cons.week_slack:
        violations.append("H4_available_after_start")
    if sp.end_week > cons.deadline_week:
        violations.append("H4_exceeds_deadline")
    # H5: owner exclusions & required languages
    if cand.profile_id in cons.excluded_profile_ids:
        violations.append("H5_excluded_profile")
    if cons.required_languages and not (cand.languages & cons.required_languages):
        violations.append("H5_missing_language")
    # H6: conflict of interest
    if cand.user_id and (cand.user_id == cons.problem_submitter_id or cand.user_id in cons.coi_user_ids):
        violations.append("H6_conflict_of_interest")
    # Role compatibility if explicitly requested
    if sp.required_role and sp.required_role != cand.profile_type:
        violations.append("H5_role_mismatch")
    return violations


def validate_allocation_hard_constraints(
    assignments: dict[str, str],  # sub_problem_id -> profile_id
    sub_problems: dict[str, SubProblemSpec],
    candidates: dict[str, CandidateProfile],
    cons: TeamConstraints,
) -> list[str]:
    """Check all H1-H6 across the full team assignment."""
    violations: list[str] = []
    # Check locked assignments
    for sp_id, req_pid in cons.locked_assignments.items():
        if assignments.get(sp_id) != req_pid:
            violations.append(f"H5_locked_violated:{sp_id}")

    by_profile: dict[str, list[SubProblemSpec]] = {}
    total_hours = 0
    for sp_id, pid in assignments.items():
        sp = sub_problems.get(sp_id)
        cand = candidates.get(pid)
        if not sp or not cand:
            violations.append(f"INVALID_REF:{sp_id}:{pid}")
            continue
        violations.extend(check_hard_constraints_single(cand, sp, cons))
        by_profile.setdefault(pid, []).append(sp)
        total_hours += sp.hours_per_week

    # H5: team size & total hours
    if len(by_profile) > cons.max_team_size:
        violations.append("H5_max_team_size")
    if total_hours > cons.max_total_hours_per_week:
        violations.append("H5_max_total_hours")

    # H2 & H3: per-week overlapping capacity & max concurrent assignments
    for pid, sps in by_profile.items():
        cand = candidates[pid]
        if len(sps) > cand.max_concurrent_assignments:
            violations.append(f"H3_max_concurrent:{pid}")
        max_w = max(sp.end_week for sp in sps)
        min_w = min(sp.start_week for sp in sps)
        for w in range(min_w, max_w + 1):
            w_hours = sum(sp.hours_per_week for sp in sps if sp.start_week <= w <= sp.end_week)
            if w_hours > cand.weekly_hours_remaining:
                violations.append(f"H2_weekly_capacity:{pid}:w{w}")
                break

    return violations


def compute_objective(
    assignments: dict[str, str],
    score_matrix: dict[tuple[str, str], float],  # (profile_id, sub_problem_id) -> [0,1]
    sub_problems: dict[str, SubProblemSpec],
    candidates: dict[str, CandidateProfile],
    weights: dict[str, float] | None = None,
) -> float:
    w = weights or DEFAULT_TEAM_WEIGHTS
    if not assignments:
        return 0.0

    # S1: sum of assignment scores
    s1 = sum(score_matrix.get((pid, sp_id), 0.0) for sp_id, pid in assignments.items())

    # S2: skill coverage ratio across all required skills
    all_req = set().union(*(sp.required_skills for sp in sub_problems.values())) if sub_problems else set()
    covered_skills: set[str] = set()
    types_present: set[str] = set()
    hours_per_pid: dict[str, int] = {}
    low_ev_count = 0

    for sp_id, pid in assignments.items():
        cand = candidates[pid]
        sp = sub_problems[sp_id]
        covered_skills |= (cand.skills & sp.required_skills)
        types_present.add(cand.profile_type)
        hours_per_pid[pid] = hours_per_pid.get(pid, 0) + sp.hours_per_week
        if cand.low_evidence:
            low_ev_count += 1

    s2 = len(covered_skills) / max(1, len(all_req))
    # S3: cross-sector balance
    s3 = 1.0 if ("researcher" in types_present and "expert" in types_present) else 0.0
    # S4: quadratic concentration penalty
    tot_h = max(1, sum(hours_per_pid.values()))
    s4 = sum(((h / tot_h) ** 2) for h in hours_per_pid.values())
    # S5: low evidence penalty
    s5 = float(low_ev_count)
    # S6: continuity bonus (same person on dependent sub-problems)
    s6 = 0.0
    for sp_id, pid in assignments.items():
        sp = sub_problems[sp_id]
        for dep in sp.depends_on:
            if assignments.get(dep) == pid:
                s6 += 1.0
    # Spread load penalty
    spread_pen = sum(candidates[pid].prior_proposal_rate for pid in set(assignments.values()))

    obj = (
        w.get("score_sum", 1.0) * s1
        + w.get("skill_coverage_bonus", 0.25) * s2
        + w.get("cross_sector_bonus", 0.15) * s3
        - w.get("concentration_penalty", 0.10) * s4
        - w.get("low_evidence_penalty", 0.10) * s5
        + w.get("continuity_bonus", 0.08) * s6
        - w.get("spread_load_penalty", 0.05) * spread_pen
    )
    return round(obj, 6)
