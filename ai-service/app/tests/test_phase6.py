import itertools

from app.agents.multi.allocators import GreedyAllocator, GreedyRepairAllocator, HungarianAllocator, ILPAllocator
from app.agents.multi.blackboard import Blackboard
from app.agents.multi.constraints import (
    CandidateProfile,
    SubProblemSpec,
    TeamConstraints,
    compute_objective,
    validate_allocation_hard_constraints,
)
from app.agents.multi.messages import validate_ma_message
from app.agents.multi.roles import ReviewerAgent, topological_schedule
from app.scoring.final_score import FORBIDDEN_SCORING_FEATURES


def test_message_validation_and_blackboard_replay():
    bad = validate_ma_message(seq=1, sender="a", receiver="b", msg_type="UnknownType", round_num=0, payload={})
    assert bad.type == "Error"

    bb = Blackboard(team_run_id="r1", max_messages=3)
    bb.post_message(
        sender="analyst",
        receiver="broadcast",
        msg_type="TaskAnnouncement",
        payload={"sub_problem_id": "sp1", "label": "Water", "required_skills": ["wash"], "effort_weeks": 4},
    )
    bb.post_message(
        sender="scout_1",
        receiver="coordinator",
        msg_type="Bid",
        payload={
            "scout_id": "scout_1",
            "sub_problem_id": "sp1",
            "ranked_candidates": [
                {"profile_id": "p1", "profile_type": "researcher", "score": 0.9, "components": {}, "proposed_hours": 8, "evidence_ids": []}
            ],
            "coverage_of_required_skills": 1.0,
        },
    )
    snap_full = bb.snapshot()
    replayed = Blackboard.replay("r1", bb.messages)
    assert replayed.snapshot()["bids"] == snap_full["bids"]
    assert len(Blackboard.replay("r1", bb.messages, until_seq=1).messages) == 1


def test_scheduler_critical_path_and_cycle_detection():
    sps = [
        {"id": "s1", "label": "A", "estimated_effort_weeks": 3, "depends_on": []},
        {"id": "s2", "label": "B", "estimated_effort_weeks": 5, "depends_on": ["s1"]},
    ]
    sched, crit, tot, cyc = topological_schedule(sps)
    assert not cyc and tot == 8 and crit == ["s1", "s2"]

    cyc_sps = [
        {"id": "s1", "label": "A", "depends_on": ["s2"]},
        {"id": "s2", "label": "B", "depends_on": ["s1"]},
    ]
    _, _, _, has_cyc = topological_schedule(cyc_sps)
    assert has_cyc


def test_hard_constraints_and_ilp_equals_bruteforce():
    sps = {
        "sp1": SubProblemSpec(id="sp1", label="T1", required_skills={"hydrology"}, hours_per_week=8, start_week=1, end_week=4),
        "sp2": SubProblemSpec(id="sp2", label="T2", required_skills={"solar"}, hours_per_week=8, start_week=1, end_week=4),
    }
    cands = {
        "p1": CandidateProfile(profile_id="p1", profile_type="researcher", weekly_hours_remaining=8, max_concurrent_assignments=2, skills={"hydrology"}),
        "p2": CandidateProfile(profile_id="p2", profile_type="expert", weekly_hours_remaining=8, max_concurrent_assignments=2, skills={"solar"}),
        "p3": CandidateProfile(profile_id="p3", profile_type="researcher", discoverable=False, weekly_hours_remaining=16),
    }
    mat = {("p1", "sp1"): 0.95, ("p1", "sp2"): 0.90, ("p2", "sp1"): 0.40, ("p2", "sp2"): 0.85, ("p3", "sp1"): 0.99}
    cons = TeamConstraints()

    # p3 is non-discoverable -> H1 violation
    assert validate_allocation_hard_constraints({"sp1": "p3"}, sps, cands, cons)

    # Brute force over valid pairs
    best_bf = -1.0
    for a1, a2 in itertools.product(["p1", "p2"], repeat=2):
        trial = {"sp1": a1, "sp2": a2}
        if not validate_allocation_hard_constraints(trial, sps, cands, cons):
            best_bf = max(best_bf, compute_objective(trial, mat, sps, cands))

    ilp_res = ILPAllocator().allocate(mat, sps, cands, cons)
    gr_res = GreedyRepairAllocator().allocate(mat, sps, cands, cons)
    h_res = HungarianAllocator().allocate(mat, sps, cands, cons)
    g_res = GreedyAllocator().allocate(mat, sps, cands, cons)
    assert not ilp_res.violations and not gr_res.violations and not h_res.violations and not g_res.violations
    assert abs(ilp_res.objective - best_bf) < 1e-4


def test_reviewer_risks_and_forbidden_features():
    from app.agents.multi.constraints import DEFAULT_TEAM_WEIGHTS

    for k in DEFAULT_TEAM_WEIGHTS:
        assert k not in FORBIDDEN_SCORING_FEATURES

    bb = Blackboard(team_run_id="r1")
    bb.sub_problems = [
        {"id": "s1", "label": "A", "hours_per_week": 10},
        {"id": "s2", "label": "B", "hours_per_week": 10},
    ]
    from app.agents.multi.allocators import Allocation

    alloc = Allocation(assignments={"s1": "p1"}, objective=0.8, violations=[], runtime_ms=1.0, strategy="greedy_repair")
    risks = ReviewerAgent().review(bb, alloc, {"p1": CandidateProfile(profile_id="p1", profile_type="researcher")})
    assert any(r["code"] == "unfilled_sub_problems" for r in risks)
