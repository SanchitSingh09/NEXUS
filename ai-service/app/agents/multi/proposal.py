from __future__ import annotations

import re
from typing import Any

from pydantic import BaseModel, Field

from app.agents.multi.allocators import Allocation
from app.agents.multi.blackboard import Blackboard
from app.agents.multi.constraints import CandidateProfile
from app.config import get_settings

_NUM_RE = re.compile(r"\b\d+(?:\.\d+)?\b")


class TeamProposalModel(BaseModel):
    members: list[dict[str, Any]]
    sub_problems: list[dict[str, Any]]
    coverage: dict[str, Any]
    timeline: dict[str, Any]
    load: dict[str, Any]
    risks: list[dict[str, Any]]
    total_score: float
    allocator_used: str
    negotiation_rounds: int
    relaxations_applied: list[str] = Field(default_factory=list)
    weights_version: str = "v1.0"
    pipeline_version: str = "v6.0"
    summary: str = ""


def _verify_summary_numbers(summary: str, allowed_numbers: set[str]) -> bool:
    for n in _NUM_RE.findall(summary):
        if n not in allowed_numbers:
            return False
    return True


def build_proposal(
    bb: Blackboard,
    alloc: Allocation,
    candidates_map: dict[str, CandidateProfile],
    risks: list[dict[str, Any]],
    *,
    negotiation_rounds: int,
    relaxations_applied: list[str],
    weights_version: str = "v1.0",
) -> TeamProposalModel:
    sp_by_id = {sp["id"]: sp for sp in bb.sub_problems}
    by_member: dict[str, dict[str, Any]] = {}
    sp_entries: list[dict[str, Any]] = []

    all_req_skills: set[str] = set()
    skill_coverage: dict[str, list[str]] = {}

    for sp_id, sp in sp_by_id.items():
        req_sk = [str(s).lower() for s in (sp.get("required_skills") or [])]
        for s in req_sk:
            all_req_skills.add(s)
            skill_coverage.setdefault(s, [])

        pid = alloc.assignments.get(sp_id)
        if pid and pid in candidates_map:
            cp = candidates_map[pid]
            pool_entry = next((x for x in bb.candidate_pools.get(sp_id, []) if x["profile_id"] == pid), {})
            h = int(sp.get("hours_per_week", 8))
            sw = int(sp.get("start_week", 1))
            ew = int(sp.get("end_week", 4))
            if pid not in by_member:
                by_member[pid] = {
                    "profile_id": pid,
                    "profile_type": cp.profile_type,
                    "sub_problem_ids": [],
                    "role": "lead" if cp.profile_type == "researcher" else "advisor",
                    "hours_per_week": 0,
                    "start_week": sw,
                    "end_week": ew,
                    "score": float(pool_entry.get("score", 0.0)),
                    "components": pool_entry.get("components", {}),
                    "evidence_ids": pool_entry.get("evidence_ids", []),
                }
            by_member[pid]["sub_problem_ids"].append(sp_id)
            by_member[pid]["hours_per_week"] += h
            by_member[pid]["start_week"] = min(by_member[pid]["start_week"], sw)
            by_member[pid]["end_week"] = max(by_member[pid]["end_week"], ew)

            for s in req_sk:
                if s in cp.skills and pid not in skill_coverage[s]:
                    skill_coverage[s].append(pid)

            sp_entries.append(
                {
                    "id": sp_id,
                    "label": sp["label"],
                    "assigned": True,
                    "lead_profile_id": pid,
                    "supporting_profile_ids": [],
                    "status": "covered",
                    "reason": "Assigned by coordinator",
                }
            )
        else:
            sp_entries.append(
                {
                    "id": sp_id,
                    "label": sp["label"],
                    "assigned": False,
                    "lead_profile_id": None,
                    "supporting_profile_ids": [],
                    "status": "unfilled",
                    "reason": "No feasible candidate satisfied all hard constraints",
                }
            )

    uncovered = sorted(s for s, pids in skill_coverage.items() if not pids)
    cov_ratio = round((len(all_req_skills) - len(uncovered)) / max(1, len(all_req_skills)), 4)

    per_member_h = {pid: m["hours_per_week"] for pid, m in by_member.items()}
    tot_h = max(1, sum(per_member_h.values()))
    conc_idx = round(sum((h / tot_h) ** 2 for h in per_member_h.values()), 4) if per_member_h else 0.0

    weeks_total = int(bb.schedule.get("weeks_total", 4))
    schedule = [
        {"sub_problem_id": sp["id"], "label": sp["label"], "start_week": sp.get("start_week", 1), "end_week": sp.get("end_week", 4)}
        for sp in bb.sub_problems
    ]

    covered_cnt = sum(1 for x in sp_entries if x["assigned"])
    summary = (
        f"Proposed team of {len(by_member)} member(s) covering {covered_cnt} of {len(sp_entries)} sub-problems "
        f"over {weeks_total} weeks (score {alloc.objective:.2f}, {len(risks)} risk flag(s))."
    )

    return TeamProposalModel(
        members=list(by_member.values()),
        sub_problems=sp_entries,
        coverage={"required_skills": skill_coverage, "uncovered_skills": uncovered, "coverage_ratio": cov_ratio},
        timeline={"weeks_total": weeks_total, "critical_path": bb.schedule.get("critical_path", []), "schedule": schedule},
        load={"per_member_hours_per_week": per_member_h, "peak_week": weeks_total, "concentration_index": conc_idx},
        risks=risks,
        total_score=round(alloc.objective, 4),
        allocator_used=alloc.strategy,
        negotiation_rounds=negotiation_rounds,
        relaxations_applied=relaxations_applied,
        weights_version=weights_version,
        pipeline_version=get_settings().TEAM_PIPELINE_VERSION,
        summary=summary,
    )
