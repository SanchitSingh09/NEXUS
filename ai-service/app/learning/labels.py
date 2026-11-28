from __future__ import annotations

from dataclasses import dataclass
from typing import Any

LABEL_SCHEME_VERSION = "v1.0"

EXCLUDED_AVAILABILITY_REASONS: frozenset[str] = frozenset(
    {
        "unavailable",
        "not available",
        "wrong time",
        "too busy",
        "schedule conflict",
        "capacity",
    }
)

EVENT_LABEL_PRECEDENCE: dict[str, tuple[int, int, float]] = {
    # event_type -> (precedence_rank, graded_label, default_weight)
    # graded_label: 3=strong pos, 2=pos, 1=weak pos, 0=unjudged/neutral, -1=negative
    "collaboration_started": (10, 3, 1.0),
    "outcome_resolved": (10, 3, 1.0),
    "accepted": (8, 2, 1.0),
    "match_accepted": (8, 2, 1.0),
    "invitation_accepted": (8, 2, 1.0),
    "rejected": (7, -1, 1.0),
    "match_rejected": (7, -1, 1.0),
    "not_relevant": (7, -1, 1.0),
    "invitation_declined": (6, -1, 0.9),
    "shortlisted": (4, 1, 0.6),
    "invited": (4, 1, 0.6),
    "clicked_profile": (2, 0, 0.2),
    "expanded_evidence": (2, 0, 0.2),
    "impression": (1, 0, 0.1),
}


@dataclass
class DerivedLabel:
    problem_id: str
    profile_id: str
    raw_label: int  # -1, 0, 1, 2, 3
    relevance_target: float  # 0.0 for negatives/unjudged, 1..3 for positives
    weight: float
    is_labelled: bool
    decisive_event: str


def build_labels(events: list[dict[str, Any]]) -> dict[tuple[str, str], DerivedLabel]:
    """Derive deterministic graded labels per (problem_id, profile_id) with precedence & reason filtering."""
    grouped: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for ev in events:
        etype = str(ev.get("event_type") or ev.get("eventType") or "")
        if etype not in EVENT_LABEL_PRECEDENCE:
            continue  # e.g. explanation_rating_* do not train the ranker
        reason = str(ev.get("reason") or "").strip().lower()
        if etype in ("rejected", "match_rejected", "not_relevant", "invitation_declined") and reason in EXCLUDED_AVAILABILITY_REASONS:
            continue
        pid = str(ev.get("problem_id") or ev.get("problemId") or "")
        prof_id = str(ev.get("profile_id") or ev.get("profileId") or "")
        if not pid or not prof_id:
            continue
        grouped.setdefault((pid, prof_id), []).append(ev)

    out: dict[tuple[str, str], DerivedLabel] = {}
    for key, evs in grouped.items():
        # Sort by (precedence, created_at)
        evs_sorted = sorted(
            evs,
            key=lambda e: (
                EVENT_LABEL_PRECEDENCE[str(e.get("event_type") or e.get("eventType"))][0],
                str(e.get("created_at") or e.get("createdAt") or ""),
            ),
        )
        top = evs_sorted[-1]
        etype = str(top.get("event_type") or top.get("eventType"))
        _, raw_lbl, wt = EVENT_LABEL_PRECEDENCE[etype]
        rel_target = float(max(0, raw_lbl))
        out[key] = DerivedLabel(
            problem_id=key[0],
            profile_id=key[1],
            raw_label=raw_lbl,
            relevance_target=rel_target,
            weight=wt,
            is_labelled=(raw_lbl != 0),
            decisive_event=etype,
        )
    return out
