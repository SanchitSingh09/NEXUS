from __future__ import annotations

import hashlib
import json
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import yaml

from app.learning.labels import LABEL_SCHEME_VERSION, build_labels
from app.retrieval.db_loader import get_pg_conn

FEATURE_SCHEMA_VERSION = "v1.0"

FEATURE_COLUMNS: tuple[str, ...] = (
    "relevance",
    "semantic",
    "skill_overlap",
    "availability_fit",
    "recency",
    "n_chunks",
    "low_evidence",
    "source_diversity",
    "verified_claims",
    "urgency_ord",
    "n_req_skills",
    "text_len_bucket",
    "has_geography",
    "past_accept_rate",
    "past_collab_count",
)

FORBIDDEN_TRAINING_FEATURES: frozenset[str] = frozenset(
    {
        "institution_name",
        "institution",
        "institution_type",
        "institution_prestige",
        "prestige",
        "gender",
        "region",
        "country",
        "city",
        "h_index",
        "hindex",
        "name",
        "display_name",
        "email",
        "user_id",
        "position",
        "displayed_position",
        "comment",
        "free_text",
    }
)


def assert_no_forbidden_features(cols: list[str] | tuple[str, ...]) -> None:
    bad = [c for c in cols if c.lower() in FORBIDDEN_TRAINING_FEATURES]
    if bad:
        raise ValueError(f"Forbidden training features detected: {bad}")


def load_learning_config(path: str | Path = "./config/learning.yaml") -> dict[str, Any]:
    p = Path(path)
    if not p.exists():
        return {
            "sample_gates": {"min_problems": 40, "min_labelled_pairs": 300, "min_positives": 60},
            "promotion_gates": {"min_ndcg5_delta": 0.01, "min_improved_or_tied_share": 0.60, "max_slice_drop": 0.05, "max_latency_ms_30_cands": 20.0, "max_concentration_increase": 0.05},
        }
    return yaml.safe_load(p.read_text(encoding="utf-8")) or {}


@dataclass
class BuiltDataset:
    dataset_id: str
    source: str
    train: list[dict[str, Any]]
    val: list[dict[str, Any]]
    test: list[dict[str, Any]]
    card: dict[str, Any]
    passes_sample_gate: bool


def build_dataset_from_records(
    impressions: list[dict[str, Any]],
    events: list[dict[str, Any]],
    *,
    source: str = "synthetic",
    out_dir: str | Path | None = None,
    learning_config_path: str | Path = "./config/learning.yaml",
    persist_db: bool = True,
) -> BuiltDataset:
    assert_no_forbidden_features(FEATURE_COLUMNS)
    labels_map = build_labels(events)

    # Sort impressions chronologically for strict as-of-time behavioural aggregates & time split
    sorted_imps = sorted(impressions, key=lambda x: str(x.get("shown_at") or x.get("shownAt") or ""))

    # Track prior positive/total counts per profile_id strictly before current impression
    prior_pos: dict[str, int] = {}
    prior_tot: dict[str, int] = {}
    rows_by_problem: dict[str, list[dict[str, Any]]] = {}
    problem_first_time: dict[str, str] = {}

    for imp in sorted_imps:
        prob_id = str(imp.get("problem_id") or imp.get("problemId"))
        shown_at = str(imp.get("shown_at") or imp.get("shownAt") or "")
        problem_first_time.setdefault(prob_id, shown_at)
        items = imp.get("items") or []

        for it in items:
            pid = str(it["profile_id"])
            feats = dict(it.get("features") or {})
            # As-of-time smoothed behavioural aggregates (Beta(1, 2) prior)
            p_cnt = prior_pos.get(pid, 0)
            t_cnt = prior_tot.get(pid, 0)
            feats["past_accept_rate"] = round((p_cnt + 1.0) / (t_cnt + 3.0), 4)
            feats["past_collab_count"] = float(min(10, p_cnt))

            vec = [float(feats.get(col, 0.0)) for col in FEATURE_COLUMNS]
            lbl = labels_map.get((prob_id, pid))
            rel_target = lbl.relevance_target if lbl else 0.0
            raw_lbl = lbl.raw_label if lbl else 0
            weight = lbl.weight if lbl else 0.1
            is_labelled = lbl.is_labelled if lbl else False

            rows_by_problem.setdefault(prob_id, []).append(
                {
                    "problem_hash": hashlib.sha256(prob_id.encode()).hexdigest()[:12],
                    "profile_hash": hashlib.sha256(pid.encode()).hexdigest()[:12],
                    "problem_id": prob_id,
                    "profile_id": pid,
                    "position": int(it.get("position", 1)),
                    "propensity": float(it.get("propensity") or 1.0 / ((1.0 + int(it.get("position", 1))) ** 0.8)),
                    "baseline_score": float(it.get("baseline_score", 0.0)),
                    "domain": str(feats.get("domain", "unknown")),
                    "urgency_ord": int(feats.get("urgency_ord", 1)),
                    "features": vec,
                    "label": rel_target,
                    "raw_label": raw_lbl,
                    "weight": weight,
                    "is_labelled": is_labelled,
                }
            )

        # Update prior counts AFTER processing this impression (prevents future leakage!)
        for it in items:
            pid = str(it["profile_id"])
            lbl = labels_map.get((prob_id, pid))
            if lbl and lbl.is_labelled:
                prior_tot[pid] = prior_tot.get(pid, 0) + 1
                if lbl.raw_label > 0:
                    prior_pos[pid] = prior_pos.get(pid, 0) + 1

    # Time-ordered split by problem (65% train, 15% val, 20% test)
    ordered_probs = sorted(problem_first_time.keys(), key=lambda p: problem_first_time[p])
    n_p = len(ordered_probs)
    i_tr = int(0.65 * n_p)
    i_va = int(0.80 * n_p)
    train_probs = set(ordered_probs[:i_tr])
    val_probs = set(ordered_probs[i_tr:i_va])
    test_probs = set(ordered_probs[i_va:])

    train_rows = [r for p in ordered_probs if p in train_probs for r in rows_by_problem[p]]
    val_rows = [r for p in ordered_probs if p in val_probs for r in rows_by_problem[p]]
    test_rows = [r for p in ordered_probs if p in test_probs for r in rows_by_problem[p]]

    all_rows = train_rows + val_rows + test_rows
    n_labelled = sum(1 for r in all_rows if r["is_labelled"])
    n_positives = sum(1 for r in all_rows if r["raw_label"] > 0)

    cfg = load_learning_config(learning_config_path)
    sg = cfg.get("sample_gates", {})
    passes_gate = (
        n_p >= int(sg.get("min_problems", 40))
        and n_labelled >= int(sg.get("min_labelled_pairs", 300))
        and n_positives >= int(sg.get("min_positives", 60))
    )

    ds_id = str(uuid.uuid4())
    card = {
        "dataset_id": ds_id,
        "source": source,
        "n_problems": n_p,
        "n_pairs": len(all_rows),
        "n_labelled_pairs": n_labelled,
        "n_positives": n_positives,
        "splits": {"train_problems": len(train_probs), "val_problems": len(val_probs), "test_problems": len(test_probs)},
        "label_scheme_version": LABEL_SCHEME_VERSION,
        "feature_schema_version": FEATURE_SCHEMA_VERSION,
        "passes_sample_gate": passes_gate,
    }

    if out_dir is not None:
        od = Path(out_dir)
        od.mkdir(parents=True, exist_ok=True)
        (od / "train.jsonl").write_text("\n".join(json.dumps(r) for r in train_rows) + "\n", encoding="utf-8")
        (od / "val.jsonl").write_text("\n".join(json.dumps(r) for r in val_rows) + "\n", encoding="utf-8")
        (od / "test.jsonl").write_text("\n".join(json.dumps(r) for r in test_rows) + "\n", encoding="utf-8")
        (od / "card.json").write_text(json.dumps(card, indent=2), encoding="utf-8")

    if persist_db:
        chk = hashlib.sha256(json.dumps(card, sort_keys=True).encode()).hexdigest()[:16]
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO training_datasets (
                        id, "createdAt", "sourceMix", "nProblems", "nPairs",
                        "timeRange", "splitSpec", "labelSchemeVersion", "featureSchemaVersion", checksum, path
                    )
                    VALUES (%s, NOW(), %s::jsonb, %s, %s, '{}'::jsonb, %s::jsonb, %s, %s, %s, %s)
                    """,
                    (
                        ds_id,
                        json.dumps({source: len(all_rows)}),
                        n_p,
                        len(all_rows),
                        json.dumps(card["splits"]),
                        LABEL_SCHEME_VERSION,
                        FEATURE_SCHEMA_VERSION,
                        chk,
                        str(out_dir or "memory"),
                    ),
                )
            conn.commit()

    return BuiltDataset(ds_id, source, train_rows, val_rows, test_rows, card, passes_gate)


def load_from_db(*, source: str = "synthetic", exclude_eval_problems: bool = True) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    with get_pg_conn() as conn:
        with conn.cursor() as cur:
            src_filter = "('real', 'synthetic')" if source == "both" else f"('{source}')"
            eval_clause = 'AND p."evaluationSet" = false' if exclude_eval_problems else ""
            cur.execute(
                f"""
                SELECT ri.id, ri."problemId" AS problem_id, ri."runId" AS run_id, ri."shownAt" AS shown_at, ri.items, ri.source
                FROM ranking_impressions ri
                LEFT JOIN problems p ON p.id = ri."problemId"
                WHERE ri.source IN {src_filter} {eval_clause}
                ORDER BY ri."shownAt" ASC
                """
            )
            imps = [dict(r) for r in cur.fetchall()]

            cur.execute(
                f"""
                SELECT fe.id, fe."problemId" AS problem_id, fe."profileId" AS profile_id,
                       fe."eventType" AS event_type, fe.reason, fe."createdAt" AS created_at, fe.source
                FROM feedback_events fe
                JOIN users u ON u.id = fe."userId"
                WHERE fe.source IN {src_filter} AND u."feedbackOptOut" = false
                ORDER BY fe."createdAt" ASC
                """
            )
            evs = [dict(r) for r in cur.fetchall()]
    return imps, evs


def rows_to_xy(rows: list[dict[str, Any]], *, bias_mode: str = "ips") -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    if not rows:
        return np.zeros((0, len(FEATURE_COLUMNS))), np.zeros(0), np.zeros(0)
    X = np.array([r["features"] for r in rows], dtype=np.float64)
    y = np.array([r["label"] for r in rows], dtype=np.float64)
    if bias_mode == "ips":
        w = np.array(
            [
                min(10.0, float(r["weight"]) / max(0.1, float(r.get("propensity", 1.0))))
                for r in rows
            ],
            dtype=np.float64,
        )
    elif bias_mode == "top5":
        w = np.array([float(r["weight"]) if int(r.get("position", 1)) <= 5 else 0.05 for r in rows], dtype=np.float64)
    else:
        w = np.array([float(r["weight"]) for r in rows], dtype=np.float64)
    return X, y, w
