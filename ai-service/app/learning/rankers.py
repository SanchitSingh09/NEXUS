from __future__ import annotations

import hashlib
import json
import pickle
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

from app.learning.dataset import FEATURE_COLUMNS, rows_to_xy

MONOTONE_SIGNS: dict[str, int] = {
    "relevance": 1,
    "semantic": 1,
    "skill_overlap": 1,
    "availability_fit": 1,
    "recency": 1,
}


def _minmax(vals: np.ndarray) -> np.ndarray:
    if len(vals) == 0:
        return vals
    lo, hi = float(np.min(vals)), float(np.max(vals))
    if hi <= lo:
        return np.ones_like(vals) * 0.5
    return (vals - lo) / (hi - lo)


class Ranker(ABC):
    name: str = "base"
    version: str = "v1.0"

    @abstractmethod
    def score(self, X: np.ndarray) -> np.ndarray:
        """Score a batch of feature vectors."""

    def save(self, model_dir: str | Path) -> tuple[str, str]:
        d = Path(model_dir)
        d.mkdir(parents=True, exist_ok=True)
        art = d / f"{self.name}.pkl"
        blob = pickle.dumps(self)
        art.write_bytes(blob)
        chk = hashlib.sha256(blob).hexdigest()[:16]
        meta = {"name": self.name, "version": self.version, "checksum": chk, "features": list(FEATURE_COLUMNS)}
        (d / f"{self.name}.meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        return str(art), chk

    @classmethod
    def load(cls, model_dir: str | Path, name: str) -> Ranker:
        d = Path(model_dir)
        art = d / f"{name}.pkl"
        meta = json.loads((d / f"{name}.meta.json").read_text(encoding="utf-8"))
        blob = art.read_bytes()
        chk = hashlib.sha256(blob).hexdigest()[:16]
        if chk != meta["checksum"]:
            raise ValueError(f"Checksum mismatch for {art}")
        return pickle.loads(blob)  # noqa: S301


class BaselineRanker(Ranker):
    name = "baseline"
    version = "baseline_v1.0"

    def score(self, X: np.ndarray) -> np.ndarray:
        # 0.50*relevance + 0.20*semantic + 0.15*skill_overlap + 0.10*availability_fit + 0.05*recency
        w = np.array([0.50, 0.20, 0.15, 0.10, 0.05])
        return X[:, :5] @ w


class LogRegRanker(Ranker):
    name = "logreg"
    version = "logreg_v1.0"

    def __init__(self, c_reg: float = 1.0) -> None:
        self.c_reg = c_reg
        self.scaler = StandardScaler()
        self.model = LogisticRegression(C=c_reg, max_iter=500, random_state=42)
        self.coef_: np.ndarray | None = None

    def fit(self, train_rows: list[dict[str, Any]], *, bias_mode: str = "ips") -> LogRegRanker:
        X, y_raw, w = rows_to_xy(train_rows, bias_mode=bias_mode)
        y = (y_raw >= 1.0).astype(int)
        Xs = self.scaler.fit_transform(X)
        if len(np.unique(y)) < 2:
            self.coef_ = np.array([0.50, 0.20, 0.15, 0.10, 0.05] + [0.0] * (X.shape[1] - 5))
            return self
        self.model.fit(Xs, y, sample_weight=w)
        coef = self.model.coef_[0].copy()
        # Sign constraint check: relevance (idx 0) and skill_overlap (idx 2) must be >= 0
        for idx in (0, 2):
            if coef[idx] < 0:
                coef[idx] = 0.05
        self.coef_ = coef
        self.model.coef_[0] = coef
        return self

    def score(self, X: np.ndarray) -> np.ndarray:
        if len(X) == 0:
            return np.zeros(0)
        Xs = self.scaler.transform(X)
        if hasattr(self.model, "classes_"):
            return self.model.predict_proba(Xs)[:, 1]
        assert self.coef_ is not None
        return 1.0 / (1.0 + np.exp(-(Xs @ self.coef_)))


class GBDTRanker(Ranker):
    """Histogram Gradient Boosted Trees with monotone constraints (max_leaf_nodes=15)."""

    name = "gbdt"
    version = "gbdt_v1.0"

    def __init__(self, learning_rate: float = 0.05, max_iter: int = 120) -> None:
        cst = [MONOTONE_SIGNS.get(col, 0) for col in FEATURE_COLUMNS]
        self.model = HistGradientBoostingRegressor(
            learning_rate=learning_rate,
            max_iter=max_iter,
            max_leaf_nodes=15,
            l2_regularization=2.0,
            early_stopping=True,
            monotonic_cst=cst,
            random_state=42,
        )
        self.fitted = False

    def fit(self, train_rows: list[dict[str, Any]], *, bias_mode: str = "ips") -> GBDTRanker:
        X, y, w = rows_to_xy(train_rows, bias_mode=bias_mode)
        if len(X) >= 20:
            self.model.fit(X, y, sample_weight=w)
            self.fitted = True
        return self

    def score(self, X: np.ndarray) -> np.ndarray:
        if len(X) == 0:
            return np.zeros(0)
        if not self.fitted:
            return BaselineRanker().score(X)
        return self.model.predict(X)


class BlendRanker(Ranker):
    name = "blend"
    version = "blend_v1.0"

    def __init__(self, learned: Ranker, lam: float = 0.5) -> None:
        self.baseline = BaselineRanker()
        self.learned = learned
        self.lam = lam

    def score(self, X: np.ndarray) -> np.ndarray:
        if len(X) == 0:
            return np.zeros(0)
        b = _minmax(self.baseline.score(X))
        lr_sc = _minmax(self.learned.score(X))
        return (1.0 - self.lam) * b + self.lam * lr_sc
