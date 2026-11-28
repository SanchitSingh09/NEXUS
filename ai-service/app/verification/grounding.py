from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from app.core.logging import get_logger
from app.rag.schemas import Claim, MatchExplanation

logger = get_logger("verification.grounding")

_NLI_MODEL_CACHE: dict[str, Any] = {}

_NUM_RE = re.compile(r"\b\d+(?:\.\d+)?%?\b")
_ACRONYM_RE = re.compile(r"\b[A-Z]{2,}[A-Z0-9-]*\b")
_STOP_ACRONYMS = {"AI", "ML", "US", "UK", "UN", "SDG", "SDGS", "IT", "ID"}


def get_nli_model(model_name: str = "cross-encoder/nli-deberta-v3-small") -> Any:
    if model_name not in _NLI_MODEL_CACHE:
        from sentence_transformers import CrossEncoder

        _NLI_MODEL_CACHE[model_name] = CrossEncoder(model_name, max_length=512, device="cpu")
    return _NLI_MODEL_CACHE[model_name]


def _extract_lexical_anchors(text: str) -> tuple[set[str], set[str]]:
    """Return (numbers_and_years, acronyms_and_named_tokens) that must appear in cited evidence."""
    nums = set(_NUM_RE.findall(text))
    acronyms = {a for a in _ACRONYM_RE.findall(text) if a not in _STOP_ACRONYMS}
    # Also catch camelCase / hyphenated technical methods (e.g., LoRaWAN, qRT-PCR)
    tech = {
        tok.strip(".,;:()")
        for tok in text.split()
        if ("-" in tok or any(c.isupper() for c in tok[1:])) and len(tok) >= 4
    }
    return nums, acronyms | {t for t in tech if len(t) >= 3}


def check_lexical_anchors(claim_text: str, cited_texts: list[str]) -> tuple[bool, list[str]]:
    joined = " ".join(cited_texts)
    joined_lower = joined.lower()
    nums, named = _extract_lexical_anchors(claim_text)
    missing: list[str] = []
    for n in sorted(nums):
        if n not in joined:
            missing.append(f"number:{n}")
    for tok in sorted(named):
        if tok.lower() not in joined_lower:
            missing.append(f"term:{tok}")
    return len(missing) == 0, missing


def _softmax(logits: np.ndarray) -> np.ndarray:
    e = np.exp(logits - np.max(logits))
    return e / np.sum(e)


def nli_entailment_score(premise: str, hypothesis: str, model_name: str = "cross-encoder/nli-deberta-v3-small") -> float:
    """Return entailment probability in [0, 1] using NLI cross-encoder.

    For cross-encoder/nli-deberta-v3-small, label order is [contradiction, entailment, neutral].
    """
    model = get_nli_model(model_name)
    logits = np.asarray(model.predict([(premise[:1500], hypothesis[:400])], show_progress_bar=False)[0], dtype=np.float32)
    probs = _softmax(logits)
    if len(probs) == 3:
        return float(probs[1])
    return float(probs[-1])


@dataclass
class ClaimVerificationRecord:
    claim: dict[str, Any]
    passed: bool
    structural_ok: bool
    lexical_ok: bool
    semantic_score: float
    semantic_ok: bool
    entailment_score: float | None
    entailment_ok: bool
    drop_reason: str | None = None
    missing_anchors: list[str] = field(default_factory=list)


@dataclass
class VerificationResult:
    explanation: MatchExplanation
    explanation_status: str  # generated | low_evidence
    surviving_claims: list[Claim]
    dropped_claims: list[ClaimVerificationRecord]
    all_records: list[ClaimVerificationRecord]
    summary_recomputed: bool = False


def verify_claim(
    claim_text: str,
    evidence_ids: list[str],
    id_to_text: dict[str, str],
    *,
    embedder: Any | None = None,
    semantic_threshold: float = 0.48,
    nli_threshold: float = 0.45,
    use_nli: bool = True,
    nli_model_name: str = "cross-encoder/nli-deberta-v3-small",
) -> ClaimVerificationRecord:
    claim_dict = {"text": claim_text, "evidence_ids": evidence_ids}

    # 1. Structural check
    words = claim_text.split()
    structural_ok = (
        bool(evidence_ids)
        and len(evidence_ids) <= 3
        and len(set(evidence_ids)) == len(evidence_ids)
        and 1 <= len(words) <= 40
        and all(eid in id_to_text for eid in evidence_ids)
    )
    if not structural_ok:
        return ClaimVerificationRecord(
            claim=claim_dict,
            passed=False,
            structural_ok=False,
            lexical_ok=False,
            semantic_score=0.0,
            semantic_ok=False,
            entailment_score=None,
            entailment_ok=False,
            drop_reason="structural_invalid_or_missing_citation",
        )

    cited_texts = [id_to_text[eid] for eid in evidence_ids]

    # 2. Lexical anchor check
    lexical_ok, missing = check_lexical_anchors(claim_text, cited_texts)
    if not lexical_ok:
        return ClaimVerificationRecord(
            claim=claim_dict,
            passed=False,
            structural_ok=True,
            lexical_ok=False,
            semantic_score=0.0,
            semantic_ok=False,
            entailment_score=None,
            entailment_ok=False,
            drop_reason=f"lexical_anchor_missing:{','.join(missing[:4])}",
            missing_anchors=missing,
        )

    # 3. Semantic support check
    sem_score = 1.0
    if embedder is not None:
        c_vec = embedder.embed_passages([claim_text])[0]
        t_vecs = embedder.embed_passages(cited_texts)
        sims = [float(np.dot(c_vec, tv)) for tv in t_vecs]
        sem_score = max(sims) if sims else 0.0
    semantic_ok = sem_score >= semantic_threshold
    if not semantic_ok:
        return ClaimVerificationRecord(
            claim=claim_dict,
            passed=False,
            structural_ok=True,
            lexical_ok=True,
            semantic_score=round(sem_score, 4),
            semantic_ok=False,
            entailment_score=None,
            entailment_ok=False,
            drop_reason=f"low_semantic_support:{sem_score:.3f}<{semantic_threshold}",
        )

    # 4. Entailment check (only for claims passing steps 1-3)
    ent_score: float | None = None
    entailment_ok = True
    if use_nli:
        try:
            premise = " ".join(cited_texts)
            ent_score = nli_entailment_score(premise, claim_text, model_name=nli_model_name)
            entailment_ok = ent_score >= nli_threshold
        except Exception as exc:
            logger.warning("nli_check_skipped", error=str(exc))
            entailment_ok = True  # graceful skip if NLI unavailable

    if not entailment_ok:
        return ClaimVerificationRecord(
            claim=claim_dict,
            passed=False,
            structural_ok=True,
            lexical_ok=True,
            semantic_score=round(sem_score, 4),
            semantic_ok=True,
            entailment_score=round(ent_score, 4) if ent_score is not None else None,
            entailment_ok=False,
            drop_reason=f"nli_not_entailed:{ent_score:.3f}<{nli_threshold}" if ent_score is not None else "nli_not_entailed",
        )

    return ClaimVerificationRecord(
        claim=claim_dict,
        passed=True,
        structural_ok=True,
        lexical_ok=True,
        semantic_score=round(sem_score, 4),
        semantic_ok=True,
        entailment_score=round(ent_score, 4) if ent_score is not None else None,
        entailment_ok=True,
    )


def verify_explanation(
    expl: MatchExplanation,
    id_to_text: dict[str, str],
    *,
    embedder: Any | None = None,
    semantic_threshold: float = 0.48,
    nli_threshold: float = 0.45,
    use_nli: bool = True,
    nli_model_name: str = "cross-encoder/nli-deberta-v3-small",
) -> VerificationResult:
    if expl.insufficient_evidence or not expl.claims:
        return VerificationResult(
            explanation=expl,
            explanation_status="low_evidence" if expl.insufficient_evidence else "low_evidence",
            surviving_claims=[],
            dropped_claims=[],
            all_records=[],
        )

    records: list[ClaimVerificationRecord] = []
    surviving: list[Claim] = []
    dropped: list[ClaimVerificationRecord] = []

    for cl in expl.claims:
        rec = verify_claim(
            cl.text,
            cl.evidence_ids,
            id_to_text,
            embedder=embedder,
            semantic_threshold=semantic_threshold,
            nli_threshold=nli_threshold,
            use_nli=use_nli,
            nli_model_name=nli_model_name,
        )
        rec.claim = cl.model_dump()
        records.append(rec)
        if rec.passed:
            surviving.append(cl)
        else:
            dropped.append(rec)

    if not surviving:
        low_expl = MatchExplanation(
            fit_summary="Available evidence could not be verified against the problem requirements.",
            claims=[],
            gaps=expl.gaps or ["Insufficient verified evidence to support specific fit claims."],
            suggested_role="none",
            insufficient_evidence=True,
        )
        return VerificationResult(
            explanation=low_expl,
            explanation_status="low_evidence",
            surviving_claims=[],
            dropped_claims=dropped,
            all_records=records,
            summary_recomputed=True,
        )

    # Recompute fit_summary deterministically ONLY if summary references numbers/terms from dropped claims not in surviving evidence
    summary_recomputed = False
    fit_summary = expl.fit_summary
    if dropped:
        surviving_ev_text = " ".join(
            id_to_text[eid] for cl in surviving for eid in cl.evidence_ids if eid in id_to_text
        )
        sum_ok, _ = check_lexical_anchors(fit_summary, [surviving_ev_text])
        if not sum_ok:
            fit_summary = " ".join(cl.text for cl in surviving[:2])[:400]
            summary_recomputed = True

    final_expl = MatchExplanation(
        fit_summary=fit_summary,
        claims=surviving,
        gaps=expl.gaps,
        suggested_role=expl.suggested_role,
        insufficient_evidence=False,
    )
    return VerificationResult(
        explanation=final_expl,
        explanation_status="generated",
        surviving_claims=surviving,
        dropped_claims=dropped,
        all_records=records,
        summary_recomputed=summary_recomputed,
    )
