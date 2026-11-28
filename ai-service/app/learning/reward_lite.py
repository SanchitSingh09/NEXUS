from __future__ import annotations

import math
from typing import Any

import numpy as np
from sklearn.linear_model import LogisticRegression


def extract_explanation_features(expl: dict[str, Any]) -> np.ndarray:
    """Extract numeric quality features from a verified MatchExplanation dict."""
    claims = expl.get("claims") or []
    n_claims = float(len(claims))
    strength_map = {"strong": 3.0, "moderate": 2.0, "weak": 1.0}
    avg_strength = (
        sum(strength_map.get(str(c.get("strength", "weak")), 1.0) for c in claims) / n_claims if n_claims > 0 else 0.0
    )
    ev_ids = {eid for c in claims for eid in (c.get("evidence_ids") or [])}
    summary = str(expl.get("fit_summary") or "")
    summary_words = float(len(summary.split()))
    has_gaps = 1.0 if (expl.get("gaps") or []) else 0.0
    digits_count = float(sum(1 for tok in summary.split() if any(ch.isdigit() for ch in tok)))
    return np.array([n_claims, avg_strength, float(len(ev_ids)), summary_words / 60.0, has_gaps, digits_count], dtype=np.float64)


class PreferenceRewardModel:
    """Bradley-Terry style pairwise preference model for best-of-n explanation selection (NOT RLHF)."""

    def __init__(self) -> None:
        self.clf = LogisticRegression(C=1.0, fit_intercept=False, random_state=42)
        self.fitted = False

    def fit(self, pairs: list[tuple[dict[str, Any], dict[str, Any]]]) -> float:
        """Fit on (chosen, rejected) pairs; returns training pairwise accuracy."""
        if len(pairs) < 4:
            return 0.0
        X_diff = []
        y = []
        for idx, (ch, rej) in enumerate(pairs):
            d = extract_explanation_features(ch) - extract_explanation_features(rej)
            if idx % 2 == 0:
                X_diff.append(d)
                y.append(1)
            else:
                X_diff.append(-d)
                y.append(0)
        X_arr = np.vstack(X_diff)
        y_arr = np.array(y)
        self.clf.fit(X_arr, y_arr)
        self.fitted = True
        preds = self.clf.predict(X_arr)
        return round(float(np.mean(preds == y_arr)), 4)

    def score(self, expl: dict[str, Any]) -> float:
        feats = extract_explanation_features(expl)
        if not self.fitted:
            return round(float(feats[0] + 0.5 * feats[1] + 0.2 * feats[2]), 4)
        logit = float(np.dot(self.clf.coef_[0], feats))
        return round(1.0 / (1.0 + math.exp(-max(-15.0, min(15.0, logit)))), 4)

    def best_of_n(self, candidates: list[dict[str, Any]]) -> dict[str, Any] | None:
        if not candidates:
            return None
        return max(candidates, key=self.score)
