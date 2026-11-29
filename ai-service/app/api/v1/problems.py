import hashlib
import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.core.errors import AIServiceError
from app.core.logging import get_logger
from app.core.security import verify_service_token
from app.llm.errors import (
    LLMAuthError,
    LLMBadOutput,
    LLMNotConfigured,
    LLMQuotaExhausted,
    LLMRateLimited,
    LLMTimeout,
    LLMUnavailable,
)
from app.llm.prompts.loader import load_prompt_registry
from app.services.breakdown import suggest_problem_breakdown
from app.services.extraction import extract_structure

router = APIRouter(
    prefix="/ai/v1",
    tags=["Problems"],
    dependencies=[Depends(verify_service_token)],
)
logger = get_logger("api.problems")


class StructureRequest(BaseModel):
    text: str = Field(min_length=1, max_length=10000)
    variant: str = "auto"


class BreakdownRequest(BaseModel):
    text: str = Field(min_length=1, max_length=10000)
    structure: dict[str, Any] | None = None


@router.post("/problems/structure")
async def structure_problem(request: Request, body: StructureRequest):
    text_hash = hashlib.sha256(body.text.encode("utf-8")).hexdigest()[:16]
    logger.info(
        "structure_request",
        request_id=getattr(request.state, "request_id", None),
        text_sha256=text_hash,
        char_length=len(body.text),
        variant=body.variant,
    )
    try:
        return await extract_structure(body.text, variant=body.variant)
    except LLMNotConfigured as exc:
        raise AIServiceError("AI_NOT_CONFIGURED", exc.message, 503) from exc
    except LLMAuthError as exc:
        raise AIServiceError("AI_AUTH_ERROR", exc.message, 502) from exc
    except LLMQuotaExhausted as exc:
        raise AIServiceError("AI_QUOTA_EXHAUSTED", exc.message, 429) from exc
    except LLMRateLimited as exc:
        raise AIServiceError("RATE_LIMITED", exc.message, 429) from exc
    except LLMBadOutput as exc:
        raise AIServiceError("AI_BAD_OUTPUT", exc.message, 502) from exc
    except LLMTimeout as exc:
        raise AIServiceError("AI_TIMEOUT", exc.message, 504) from exc
    except LLMUnavailable as exc:
        raise AIServiceError("AI_UNAVAILABLE", exc.message, 503) from exc


@router.post("/problems/breakdown")
async def breakdown_problem(request: Request, body: BreakdownRequest):
    text_hash = hashlib.sha256(body.text.encode("utf-8")).hexdigest()[:16]
    logger.info(
        "breakdown_request",
        request_id=getattr(request.state, "request_id", None),
        text_sha256=text_hash,
        char_length=len(body.text),
    )
    try:
        return await suggest_problem_breakdown(body.text, body.structure)
    except (LLMTimeout, LLMUnavailable) as exc:
        raise AIServiceError("AI_UNAVAILABLE", exc.message, 503) from exc
    except LLMRateLimited as exc:
        raise AIServiceError("RATE_LIMITED", exc.message, 429) from exc


@router.get("/prompts")
async def list_prompts():
    reg = load_prompt_registry()
    return {
        "prompts": [
            {"name": p.name, "version": p.version, "prompt_version": p.prompt_version}
            for p in reg.values()
        ]
    }


@router.get("/eval/latest")
async def latest_eval():
    report_path = Path(__file__).resolve().parents[3] / "reports" / "prompt_eval.json"
    if not report_path.exists():
        raise AIServiceError("NOT_FOUND", "No prompt evaluation report found", 404)
    return json.loads(report_path.read_text(encoding="utf-8"))
