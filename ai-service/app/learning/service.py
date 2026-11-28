from __future__ import annotations

import json
import uuid
from typing import Any

import numpy as np

from app.config import get_settings
from app.learning.dataset import FEATURE_COLUMNS, build_dataset_from_records, load_from_db
from app.learning.evaluate import evaluate_ranker
from app.learning.gates import evaluate_promotion_gates
from app.learning.rankers import BaselineRanker, BlendRanker, GBDTRanker, LogRegRanker, Ranker
from app.retrieval.db_loader import get_pg_conn


class RankerService:
    def __init__(self) -> None:
        self._mode: str | None = None
        self._active_ranker: Ranker = BaselineRanker()
        self._active_model_id: str | None = None
        self._rollback_log: list[dict[str, Any]] = []

    @property
    def mode(self) -> str:
        return self._mode or get_settings().LEARNED_RANKER

    def set_mode(self, mode: str) -> None:
        if mode not in ("off", "shadow", "interleave", "on"):
            raise ValueError(f"Invalid mode: {mode}")
        self._mode = mode

    def get_active_ranker(self) -> Ranker:
        if self.mode == "off":
            return BaselineRanker()
        return self._active_ranker

    def rollback_to_baseline(self, reason: str = "manual_rollback") -> dict[str, Any]:
        self._active_ranker = BaselineRanker()
        self._active_model_id = None
        self._mode = "off"
        entry = {"reason": reason, "mode": "off", "ranker": "baseline_v1.0"}
        self._rollback_log.append(entry)
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute('UPDATE ranker_models SET status = \'retired\' WHERE status = \'active\'')
            conn.commit()
        return entry

    def train_and_register(self, *, source: str = "synthetic", out_dir: str = "./models/ranker_v1") -> dict[str, Any]:
        imps, evs = load_from_db(source=source, exclude_eval_problems=True)
        ds = build_dataset_from_records(imps, evs, source=source, out_dir=f"./.datasets/{source}_latest", persist_db=True)
        if not ds.train or not ds.test:
            return {"ok": False, "error": "Insufficient data to split train/test", "card": ds.card}

        lr = LogRegRanker().fit(ds.train, bias_mode="ips")
        gb = GBDTRanker().fit(ds.train, bias_mode="ips")

        # Select blend lambda on validation
        best_lam = 0.5
        best_val_n5 = -1.0
        for lam in (0.25, 0.5, 0.75, 1.0):
            bl = BlendRanker(gb, lam=lam)
            vm = evaluate_ranker(bl, ds.val or ds.test)
            if vm["ndcg_5"] > best_val_n5:
                best_val_n5 = vm["ndcg_5"]
                best_lam = lam
        blend = BlendRanker(gb, lam=best_lam)

        X_samp = np.array([r["features"] for r in ds.test[:30]], dtype=np.float64)

        # Negative control: shuffled labels
        import random

        rng = random.Random(99)
        shuf_train = [{**r, "label": rng.choice([0.0, 1.0, 2.0])} for r in ds.train]
        shuf_gb = GBDTRanker().fit(shuf_train, bias_mode="naive")
        shuf_eval = evaluate_ranker(shuf_gb, ds.test)

        candidates_out = []
        for model in (BaselineRanker(), lr, gb, blend):
            met = evaluate_ranker(model, ds.test)
            gate_res = evaluate_promotion_gates(
                eval_metrics=met,
                passes_sample_gate=(ds.passes_sample_gate and source == "real"),
                ranker=model,
                X_sample=X_samp,
                shuffled_eval_metrics=shuf_eval if model.name != "baseline" else None,
            )
            art_path, chk = model.save(out_dir)
            mid = str(uuid.uuid4())
            with get_pg_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO ranker_models (
                            id, name, version, algorithm, status, "trainedAt", "trainingDatasetId",
                            "featureList", hyperparams, metrics, "artifactPath", checksum, "createdBy", notes
                        )
                        VALUES (%s, %s, %s, %s, 'candidate', NOW(), %s, %s::jsonb, %s::jsonb, %s::jsonb, %s, %s, 'system', %s)
                        """,
                        (
                            mid,
                            model.name,
                            model.version,
                            model.name,
                            ds.dataset_id,
                            json.dumps(list(FEATURE_COLUMNS)),
                            json.dumps({"source": source, "lambda": best_lam if model.name == "blend" else None}),
                            json.dumps({"eval": met, "gates": gate_res}),
                            art_path,
                            chk,
                            f"source={source}",
                        ),
                    )
                conn.commit()
            candidates_out.append({"model_id": mid, "name": model.name, "metrics": met, "gates": gate_res})

        return {"ok": True, "dataset": ds.card, "models": candidates_out, "negative_control": shuf_eval}

    def promote_model(self, model_id: str, reviewer_note: str) -> dict[str, Any]:
        if not reviewer_note.strip():
            return {"ok": False, "error": "REVIEWER_NOTE_REQUIRED"}
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute('SELECT id, name, "artifactPath", metrics FROM ranker_models WHERE id = %s', (model_id,))
                row = cur.fetchone()
                if not row:
                    return {"ok": False, "error": "NOT_FOUND"}
                gates = (row["metrics"] or {}).get("gates") or {}
                if not gates.get("passed", False):
                    return {"ok": False, "error": "GATES_FAILED", "reasons": gates.get("reasons", [])}
                cur.execute('UPDATE ranker_models SET status = \'retired\' WHERE status = \'active\'')
                cur.execute(
                    'UPDATE ranker_models SET status = \'active\', notes = %s WHERE id = %s',
                    (reviewer_note[:300], model_id),
                )
            conn.commit()
        from pathlib import Path

        art = Path(row["artifactPath"])
        self._active_ranker = Ranker.load(art.parent, row["name"])
        self._active_model_id = model_id
        self._mode = "on"
        return {"ok": True, "active_model_id": model_id, "mode": "on"}


ranker_service = RankerService()
