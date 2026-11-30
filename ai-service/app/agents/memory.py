from __future__ import annotations

import re
from typing import Any

import numpy as np

from app.core.logging import get_logger
from app.retrieval.db_loader import get_pg_conn

logger = get_logger("memory")


def estimate_tokens(text: str) -> int:
    return max(1, int(len(text.split()) * 1.3))


def compact_observations(observations: list[str], budget_chars: int = 4500) -> str:
    """Keep the latest observation in full and compress older ones to one line each."""
    if not observations:
        return "(none yet)"
    joined = "\n\n".join(observations)
    if len(joined) <= budget_chars or len(observations) == 1:
        return joined
    older = [obs.splitlines()[0][:140] for obs in observations[:-1]]
    return "\n".join(older) + "\n\n" + observations[-1]


def resolve_references(user_message: str, session_state: dict[str, Any] | None) -> str:
    """Resolve ordinal references ('the first one', 'second candidate', 'top two') from structured session state."""
    if not session_state:
        return user_message
    cands: list[str] = session_state.get("last_candidates") or []
    if not cands:
        return user_message
    msg = user_message
    if re.search(r"\b(first one|1st one|first candidate)\b", msg, re.I) and len(cands) >= 1:
        msg += f" [Resolved reference: first={cands[0]}]"
    if re.search(r"\b(second one|2nd one|second candidate)\b", msg, re.I) and len(cands) >= 2:
        msg += f" [Resolved reference: second={cands[1]}]"
    if re.search(r"\b(first two|top two)\b", msg, re.I) and len(cands) >= 2:
        msg += f" [Resolved reference: top_two={cands[:2]}]"
    if re.search(r"\b(top three|first three)\b", msg, re.I) and len(cands) >= 3:
        msg += f" [Resolved reference: top_three={cands[:3]}]"
    return msg


def retrieve_user_memories(
    user_id: str,
    query: str,
    *,
    embedder: Any | None = None,
    limit: int = 3,
    threshold: float = 0.30,
) -> list[dict[str, Any]]:
    """Retrieve up to 3 user-scoped memories (180-day active window, strict user_id isolation)."""
    try:
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, key, value, scope::text, "problemId"
                    FROM agent_memory
                    WHERE "userId" = %s
                      AND "lastUsedAt" >= NOW() - INTERVAL '180 days'
                    ORDER BY "lastUsedAt" DESC
                    LIMIT 25
                    """,
                    (user_id,),
                )
                rows = [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        logger.warning("retrieve_user_memories_db_unavailable", error=str(exc))
        return []

    if not rows:
        return []

    scored: list[tuple[float, dict[str, Any]]] = []
    if embedder is not None:
        try:
            q_vec = embedder.embed_query(query)
            texts = [f"{r['key']}: {r['value']}" for r in rows]
            m_vecs = embedder.embed_passages(texts)
            for row, mv in zip(rows, m_vecs):
                sim = float(np.dot(q_vec, mv))
                if sim >= threshold:
                    scored.append((sim, row))
        except Exception:
            scored = [(0.5, r) for r in rows[:limit]]
    else:
        q_terms = set(query.lower().split())
        for r in rows:
            m_terms = set(f"{r['key']} {r['value']}".lower().split())
            sim = len(q_terms & m_terms) / max(1, len(q_terms | m_terms))
            if sim >= 0.05 or len(rows) <= limit:
                scored.append((sim, r))

    scored.sort(key=lambda x: -x[0])
    chosen = [r for _, r in scored[:limit]]
    if chosen:
        try:
            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        'UPDATE agent_memory SET "lastUsedAt" = NOW(), "useCount" = "useCount" + 1 WHERE id = ANY(%s)',
                        ([c["id"] for c in chosen],),
                    )
                conn.commit()
        except Exception as exc:
            logger.warning("update_user_memories_db_unavailable", error=str(exc))
    return chosen


def detect_memory_conflict(user_id: str, key: str, new_value: str) -> dict[str, Any] | None:
    try:
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    'SELECT id, key, value FROM agent_memory WHERE "userId" = %s AND LOWER(key) = LOWER(%s) LIMIT 1',
                    (user_id, key),
                )
                row = cur.fetchone()
                if row and row["value"].strip().lower() != new_value.strip().lower():
                    return dict(row)
    except Exception as exc:
        logger.warning("detect_memory_conflict_db_unavailable", error=str(exc))
    return None
