from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass, field
from typing import Any

from app.agents.multi.messages import MaEnvelope, validate_ma_message


@dataclass
class Blackboard:
    team_run_id: str
    problem: dict[str, Any] = field(default_factory=dict)
    constraints: dict[str, Any] = field(default_factory=dict)
    sub_problems: list[dict[str, Any]] = field(default_factory=list)
    schedule: dict[str, Any] = field(default_factory=dict)
    candidate_pools: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    bids: dict[str, dict[str, Any]] = field(default_factory=dict)
    conflicts: list[dict[str, Any]] = field(default_factory=list)
    assignments: list[dict[str, Any]] = field(default_factory=list)
    risks: list[dict[str, Any]] = field(default_factory=list)
    round: int = 0
    version: int = 0
    max_messages: int = 200
    messages: list[MaEnvelope] = field(default_factory=list)

    def post_message(
        self,
        *,
        sender: str,
        receiver: str,
        msg_type: str,
        payload: dict[str, Any],
        round_num: int | None = None,
    ) -> MaEnvelope | None:
        if len(self.messages) >= self.max_messages:
            return None
        seq = len(self.messages) + 1
        r = self.round if round_num is None else round_num
        env = validate_ma_message(
            seq=seq,
            sender=sender,
            receiver=receiver,
            msg_type=msg_type,
            round_num=r,
            payload=payload,
        )
        self.messages.append(env)
        self._apply_message(env)
        self.version += 1
        return env

    def _apply_message(self, env: MaEnvelope) -> None:
        t = env.type
        p = env.payload
        if t == "TaskAnnouncement":
            sp_id = p["sub_problem_id"]
            if not any(sp.get("id") == sp_id for sp in self.sub_problems):
                self.sub_problems.append({"id": sp_id, **p})
        elif t == "Bid":
            self.bids[p["sub_problem_id"]] = p
            self.candidate_pools[p["sub_problem_id"]] = p.get("ranked_candidates", [])
        elif t == "NoBid":
            self.bids[p["sub_problem_id"]] = p
            self.candidate_pools[p["sub_problem_id"]] = []
        elif t == "Conflict":
            self.conflicts.append(p)
        elif t == "Assignment":
            self.assignments = [a for a in self.assignments if a.get("sub_problem_id") != p["sub_problem_id"]]
            self.assignments.append(p)

    def snapshot(self) -> dict[str, Any]:
        return deepcopy(
            {
                "team_run_id": self.team_run_id,
                "version": self.version,
                "round": self.round,
                "sub_problems": self.sub_problems,
                "schedule": self.schedule,
                "bids": self.bids,
                "conflicts": self.conflicts,
                "assignments": self.assignments,
                "risks": self.risks,
                "messages_count": len(self.messages),
            }
        )

    @classmethod
    def replay(
        cls,
        team_run_id: str,
        messages: list[MaEnvelope],
        *,
        until_seq: int | None = None,
        problem: dict[str, Any] | None = None,
        constraints: dict[str, Any] | None = None,
    ) -> Blackboard:
        bb = cls(team_run_id=team_run_id, problem=problem or {}, constraints=constraints or {})
        for env in sorted(messages, key=lambda m: m.seq):
            if until_seq is not None and env.seq > until_seq:
                break
            bb.round = max(bb.round, env.round)
            bb.messages.append(env)
            bb._apply_message(env)
            bb.version += 1
        return bb
