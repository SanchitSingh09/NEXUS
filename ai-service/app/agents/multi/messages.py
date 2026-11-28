from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

MessageType = Literal[
    "TaskAnnouncement",
    "Bid",
    "NoBid",
    "Conflict",
    "Counter",
    "Assignment",
    "Revision",
    "Accept",
    "Reject",
    "Info",
    "Error",
]


class TaskAnnouncementPayload(BaseModel):
    sub_problem_id: str
    label: str
    required_skills: list[str]
    effort_weeks: int = Field(ge=1, le=52)
    hours_per_week: int = Field(default=8, ge=1, le=40)
    priority: int = Field(default=1, ge=1, le=10)
    start_week: int = Field(default=1, ge=1)
    end_week: int = Field(default=4, ge=1)
    constraints: dict[str, Any] = Field(default_factory=dict)


class BidCandidateItem(BaseModel):
    profile_id: str
    profile_type: Literal["researcher", "expert"]
    score: float = Field(ge=0.0, le=1.0)
    components: dict[str, Any] = Field(default_factory=dict)
    proposed_hours: int = Field(default=8, ge=1, le=40)
    evidence_ids: list[str] = Field(default_factory=list)


class BidPayload(BaseModel):
    scout_id: str
    sub_problem_id: str
    ranked_candidates: list[BidCandidateItem] = Field(max_length=5)
    coverage_of_required_skills: float = Field(ge=0.0, le=1.0)
    confidence_note: str = ""


class NoBidPayload(BaseModel):
    scout_id: str
    sub_problem_id: str
    reason: Literal["no_candidates", "all_unavailable", "low_evidence", "scout_error"]


class ConflictPayload(BaseModel):
    profile_id: str
    sub_problem_ids: list[str]
    reason: Literal["capacity", "max_assignments", "overlapping_time", "unfilled"]
    details: str = ""


class CounterPayload(BaseModel):
    sub_problem_id: str
    request: Literal["next_best", "relax_constraint", "reduce_hours"]
    params: dict[str, Any] = Field(default_factory=dict)


class AssignmentPayload(BaseModel):
    sub_problem_id: str
    profile_id: str
    profile_type: Literal["researcher", "expert"]
    hours_per_week: int
    start_week: int
    end_week: int
    score: float


class RevisionPayload(BaseModel):
    reason: str
    changes: list[dict[str, Any]] = Field(default_factory=list)


class AcceptRejectPayload(BaseModel):
    proposal_version: int
    by: str
    reason: str = ""


class InfoPayload(BaseModel):
    message: str
    meta: dict[str, Any] = Field(default_factory=dict)


class ErrorPayload(BaseModel):
    code: str
    message: str


PAYLOAD_MODELS: dict[str, type[BaseModel]] = {
    "TaskAnnouncement": TaskAnnouncementPayload,
    "Bid": BidPayload,
    "NoBid": NoBidPayload,
    "Conflict": ConflictPayload,
    "Counter": CounterPayload,
    "Assignment": AssignmentPayload,
    "Revision": RevisionPayload,
    "Accept": AcceptRejectPayload,
    "Reject": AcceptRejectPayload,
    "Info": InfoPayload,
    "Error": ErrorPayload,
}


class MaEnvelope(BaseModel):
    seq: int = Field(ge=1)
    sender: str
    receiver: str
    type: MessageType
    round: int = Field(default=0, ge=0)
    payload: dict[str, Any]


def validate_ma_message(
    *,
    seq: int,
    sender: str,
    receiver: str,
    msg_type: str,
    round_num: int,
    payload: dict[str, Any],
) -> MaEnvelope:
    model_cls = PAYLOAD_MODELS.get(msg_type)
    if model_cls is None:
        return MaEnvelope(
            seq=seq,
            sender="supervisor",
            receiver="broadcast",
            type="Error",
            round=round_num,
            payload=ErrorPayload(code="UNKNOWN_MESSAGE_TYPE", message=f"Unknown message type: {msg_type}").model_dump(),
        )
    try:
        validated = model_cls.model_validate(payload)
        return MaEnvelope(
            seq=seq,
            sender=sender,
            receiver=receiver,
            type=msg_type,  # type: ignore[arg-type]
            round=round_num,
            payload=validated.model_dump(),
        )
    except Exception as exc:
        return MaEnvelope(
            seq=seq,
            sender="supervisor",
            receiver="broadcast",
            type="Error",
            round=round_num,
            payload=ErrorPayload(code="INVALID_PAYLOAD", message=str(exc)[:200]).model_dump(),
        )
