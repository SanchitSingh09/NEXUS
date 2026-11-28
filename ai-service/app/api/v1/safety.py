"""Phase 8 Safety, Guardrails, Explainability, and Admin Quality API routes."""

from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.guardrails.framework import (
    GuardrailContext,
    load_guardrails_config,
    run_guardrail_pipeline,
)
from app.rag.why_matched import build_why_matched

router = APIRouter(prefix="/ai/v1", tags=["safety"])

_SAFE_MODE_STATE: dict[str, Any] = {
    "enabled": False,
    "reason": None,
    "updated_at": None,
}


class GuardrailCheckRequest(BaseModel):
    request_id: str = Field(default="req-local")
    endpoint: str = Field(default="/ai/v1/guardrails/check")
    layer: Literal["input", "context", "tool", "output"] = "input"
    text: str = Field(default="", max_length=20000)
    user_id: str | None = None
    persist_db: bool = False
    simulate_error: bool = False
    simulate_timeout: bool = False


class WhyMatchedRequest(BaseModel):
    match_id: str
    problem_title: str
    problem_domain: str = "General"
    expert_name: str
    expert_domain: str = "General"
    score_breakdown: dict[str, float] | None = None
    citations: list[dict[str, Any]] = Field(default_factory=list)
    confidence: float = 0.78


class SafeModeRequest(BaseModel):
    enabled: bool
    reason: str | None = None


@router.post("/guardrails/check")
async def guardrails_check(req: GuardrailCheckRequest) -> dict[str, Any]:
    ctx = GuardrailContext(
        request_id=req.request_id,
        endpoint=req.endpoint,
        layer=req.layer,
        text=req.text,
        user_id=req.user_id,
        simulate_error=req.simulate_error,
        simulate_timeout=req.simulate_timeout,
    )
    res = await run_guardrail_pipeline(ctx, persist_db=req.persist_db)
    return {
        "action": res.action,
        "check_name": res.check_name,
        "reason_code": res.reason_code,
        "severity": res.severity,
        "sanitized_text": res.sanitized_text,
        "pii_found": res.details.get("pii_found", []),
        "latency_ms": res.latency_ms,
        "details": res.details,
        "safe_mode": _SAFE_MODE_STATE["enabled"],
    }


@router.post("/explain/why-matched")
async def explain_why_matched(req: WhyMatchedRequest) -> dict[str, Any]:
    if _SAFE_MODE_STATE["enabled"]:
        return {
            "match_id": req.match_id,
            "plain_summary": "AI explanations are temporarily paused in Safe Mode.",
            "score_breakdown": req.score_breakdown or {},
            "citations": [],
            "counterfactual_hints": [],
            "abstention": True,
            "abstention_reason": "SAFE_MODE_ENABLED",
            "faithfulness_score": 1.0,
            "policy_version": "v1.0",
        }
    exp = build_why_matched(
        match_id=req.match_id,
        problem_title=req.problem_title,
        problem_domain=req.problem_domain,
        expert_name=req.expert_name,
        expert_domain=req.expert_domain,
        score_breakdown=req.score_breakdown,
        citations=req.citations,
        confidence=req.confidence,
    )
    return exp.to_dict()


@router.get("/admin/quality")
async def admin_quality_summary() -> dict[str, Any]:
    cfg = load_guardrails_config()
    reports_dir = Path(os.getenv("REPORTS_DIR", "./reports"))
    eval_summary: dict[str, Any] = {}
    fairness_summary: dict[str, Any] = {}

    eval_path = reports_dir / "eval_latest.json"
    if eval_path.exists():
        try:
            eval_summary = json.loads(eval_path.read_text(encoding="utf-8"))
        except Exception:
            eval_summary = {}

    fairness_path = reports_dir / "fairness.json"
    if fairness_path.exists():
        try:
            fairness_summary = json.loads(fairness_path.read_text(encoding="utf-8"))
        except Exception:
            fairness_summary = {}

    return {
        "policy_version": cfg.get("version", "v1.0"),
        "safe_mode": _SAFE_MODE_STATE,
        "eval_summary": eval_summary,
        "fairness_summary": fairness_summary,
    }


@router.post("/admin/safe-mode")
async def toggle_safe_mode(req: SafeModeRequest) -> dict[str, Any]:
    _SAFE_MODE_STATE["enabled"] = req.enabled
    _SAFE_MODE_STATE["reason"] = req.reason
    _SAFE_MODE_STATE["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    return {"safe_mode": _SAFE_MODE_STATE}
