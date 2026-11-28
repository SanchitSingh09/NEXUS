from __future__ import annotations

import argparse
import json
import math
import random
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from app.retrieval.db_loader import get_pg_conn


def _sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-max(-20.0, min(20.0, x))))


def simulate_feedback(
    *,
    n_problems: int = 120,
    seed: int = 7,
    eta: float = 0.8,
    noise_only: bool = False,
    persist_db: bool = True,
) -> dict[str, Any]:
    """Generate synthetic impressions & feedback events for pipeline validation only.

    Hidden true utility is deliberately DIFFERENT from baseline weights:
      U = 0.40 * recency + 0.30 * skill_overlap + 0.20 * availability_fit + 0.10 * relevance + noise
    """
    rng = random.Random(seed)
    n_cands = 12
    now = datetime.now(timezone.utc)
    impressions: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    domains = ["clean-water-sanitation", "renewable-energy", "healthcare-access", "climate-resilience", "sustainable-agriculture"]
    urgencies = ["low", "medium", "high", "critical"]

    for p_idx in range(n_problems):
        prob_id = f"syn-prob-{seed}-{p_idx:04d}"
        run_id = str(uuid.uuid4())
        shown_at = now - timedelta(hours=(n_problems - p_idx) * 2)
        domain = domains[p_idx % len(domains)]
        urgency = urgencies[p_idx % len(urgencies)]
        n_req_skills = rng.randint(1, 5)
        text_len_bucket = rng.randint(1, 3)

        items: list[dict[str, Any]] = []
        for c_idx in range(n_cands):
            prof_id = f"syn-prof-{c_idx:03d}"
            rel = round(rng.uniform(0.1, 0.95), 4)
            sem = round(rng.uniform(0.2, 0.95), 4)
            sk = round(rng.uniform(0.0, 1.0), 4)
            av = rng.choice([0.5, 1.0])
            rec = round(rng.uniform(0.3, 1.0), 4)
            baseline_sc = round(0.50 * rel + 0.20 * sem + 0.15 * sk + 0.10 * av + 0.05 * rec, 4)

            if noise_only:
                true_util = rng.uniform(-2.0, 2.0)
            else:
                urg_boost = 0.35 if urgency in ("high", "critical") else 0.15
                true_util = (
                    0.40 * rec
                    + 0.35 * sk
                    + urg_boost * av
                    + 0.15 * rel
                    - 0.20 * sem
                    + rng.gauss(0.0, 0.08)
                )

            items.append(
                {
                    "profile_id": prof_id,
                    "profile_type": "researcher" if c_idx % 2 == 0 else "expert",
                    "baseline_score": baseline_sc,
                    "true_util": true_util,
                    "features": {
                        "relevance": rel,
                        "semantic": sem,
                        "skill_overlap": sk,
                        "availability_fit": av,
                        "recency": rec,
                        "n_chunks": rng.randint(1, 5),
                        "low_evidence": 1.0 if rel < 0.3 else 0.0,
                        "source_diversity": rng.randint(1, 3),
                        "verified_claims": rng.randint(0, 4),
                        "urgency_ord": urgencies.index(urgency),
                        "n_req_skills": n_req_skills,
                        "text_len_bucket": text_len_bucket,
                        "has_geography": 1.0,
                        "domain": domain,
                        "past_accept_rate": round(0.3 + 0.4 * (c_idx % 3) / 2.0, 3),
                        "past_collab_count": float(c_idx % 4),
                    },
                }
            )

        # Sort by baseline score for realistic position bias
        items.sort(key=lambda x: -float(x["baseline_score"]))

        # 5% exploration swap into rank 3
        exp_flag = rng.random() < 0.05
        if exp_flag and len(items) >= 6:
            swap_i = rng.randint(3, 5)
            items[2], items[swap_i] = items[swap_i], items[2]

        logged_items = []
        is_lazy = rng.random() < 0.10
        is_random = rng.random() < 0.10

        for pos, it in enumerate(items, start=1):
            propensity = round(1.0 / ((1.0 + pos) ** eta), 4)
            logged_items.append(
                {
                    "profile_id": it["profile_id"],
                    "profile_type": it["profile_type"],
                    "position": pos,
                    "features": it["features"],
                    "baseline_score": it["baseline_score"],
                    "learned_score": None,
                    "exploration_flag": exp_flag and pos == 3,
                    "propensity": propensity,
                }
            )

            if is_lazy:
                continue
            examined = rng.random() < propensity
            if not examined:
                continue

            p_pos = 0.5 if is_random else _sigmoid((float(it["true_util"]) - 0.45) * 4.5)
            if rng.random() < p_pos:
                etype = "collaboration_started" if rng.random() < 0.2 else "accepted"
                events.append(
                    {
                        "id": str(uuid.uuid4()),
                        "problem_id": prob_id,
                        "profile_id": it["profile_id"],
                        "profile_type": it["profile_type"],
                        "event_type": etype,
                        "reason": None,
                        "ranking_position": pos,
                        "shown_in_run_id": run_id,
                        "source": "synthetic",
                        "created_at": (shown_at + timedelta(minutes=pos)).isoformat(),
                    }
                )
            elif rng.random() < 0.45:
                events.append(
                    {
                        "id": str(uuid.uuid4()),
                        "problem_id": prob_id,
                        "profile_id": it["profile_id"],
                        "profile_type": it["profile_type"],
                        "event_type": "rejected",
                        "reason": "wrong domain",
                        "ranking_position": pos,
                        "shown_in_run_id": run_id,
                        "source": "synthetic",
                        "created_at": (shown_at + timedelta(minutes=pos)).isoformat(),
                    }
                )

        impressions.append(
            {
                "id": str(uuid.uuid4()),
                "problem_id": prob_id,
                "run_id": run_id,
                "surface": "matches_tab",
                "ranker_version": "baseline_v1.0",
                "shown_at": shown_at.isoformat(),
                "items": logged_items,
                "source": "synthetic",
            }
        )

    if persist_db:
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute('DELETE FROM ranking_impressions WHERE source = \'synthetic\'')
                cur.execute('DELETE FROM feedback_events WHERE source = \'synthetic\'')
                cur.execute('SELECT id FROM users LIMIT 1')
                urow = cur.fetchone()
                uid = urow["id"] if urow else str(uuid.uuid4())
                for imp in impressions:
                    cur.execute(
                        """
                        INSERT INTO ranking_impressions (id, "problemId", "runId", surface, "rankerVersion", "shownAt", items, source)
                        VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, 'synthetic')
                        """,
                        (imp["id"], imp["problem_id"], imp["run_id"], imp["surface"], imp["ranker_version"], imp["shown_at"], json.dumps(imp["items"])),
                    )
                for ev in events:
                    cur.execute(
                        """
                        INSERT INTO feedback_events (
                            id, "problemId", "profileId", "profileType", "userId", "eventType",
                            reason, "rankingPosition", surface, "rankerVersion", "shownInRunId", source, "createdAt", "updatedAt"
                        )
                        VALUES (%s, %s, %s, %s::"ProfileType", %s, %s, %s, %s, 'matches_tab', 'baseline_v1.0', %s, 'synthetic', %s, NOW())
                        """,
                        (ev["id"], ev["problem_id"], ev["profile_id"], ev["profile_type"], uid, ev["event_type"], ev["reason"], ev["ranking_position"], ev["shown_in_run_id"], ev["created_at"]),
                    )
                cur.execute(
                    """
                    INSERT INTO synthetic_runs (id, "generatorVersion", params, seed, "createdAt", "nEvents")
                    VALUES (%s, 'sim_v1.0', %s::jsonb, %s, NOW(), %s)
                    """,
                    (str(uuid.uuid4()), json.dumps({"n_problems": n_problems, "eta": eta, "noise_only": noise_only}), seed, len(events)),
                )
            conn.commit()

    return {"impressions": impressions, "events": events, "n_impressions": len(impressions), "n_events": len(events)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--problems", type=int, default=120)
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--noise-only", action="store_true")
    args = parser.parse_args()
    res = simulate_feedback(n_problems=args.problems, seed=args.seed, noise_only=args.noise_only, persist_db=True)
    print(f"Simulated {res['n_impressions']} impressions and {res['n_events']} synthetic feedback events (noise_only={args.noise_only}).")
