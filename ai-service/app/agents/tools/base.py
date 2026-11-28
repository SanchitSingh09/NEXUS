from __future__ import annotations

import asyncio
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel, ConfigDict, ValidationError


class StrictToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


@dataclass
class ToolContext:
    user_id: str
    role: str
    session_id: str
    run_id: str
    request_id: str
    seen_profile_ids: set[str] = field(default_factory=set)
    seen_problem_ids: set[str] = field(default_factory=set)


@dataclass
class ToolResult:
    ok: bool
    data: Any = None
    error_code: str | None = None
    error_message: str | None = None
    truncated: bool = False
    summary_for_model: str = ""


class BaseTool(ABC):
    name: str
    description: str
    input_model: type[BaseModel]
    side_effect: bool = False
    requires_seen_profile: bool = False
    allowed_roles: frozenset[str] = frozenset({"citizen", "researcher", "expert", "admin"})
    timeout_s: float = 8.0

    @abstractmethod
    async def execute(self, ctx: ToolContext, args: BaseModel) -> ToolResult:
        """Execute tool logic with server-side authorisation checks."""

    def preview(self, args: BaseModel) -> dict[str, Any]:
        """Human-readable preview for confirmation-gated side-effect tools."""
        return {"tool": self.name, "summary": f"Execute {self.name}", "args": args.model_dump()}

    def json_schema(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "description": self.description,
            "side_effect": self.side_effect,
            "parameters": self.input_model.model_json_schema(),
        }


def truncate_summary(text: str, max_chars: int = 2400, omitted_count: int = 0) -> tuple[str, bool]:
    if len(text) <= max_chars and omitted_count == 0:
        return text, False
    suffix = f"\n[truncated, {omitted_count} more]" if omitted_count > 0 else "\n[truncated]"
    return text[: max_chars - len(suffix)] + suffix, True


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, BaseTool] = {}

    def register(self, tool: BaseTool) -> None:
        self._tools[tool.name] = tool

    def get(self, name: str) -> BaseTool | None:
        return self._tools.get(name)

    def list_tools(self) -> list[BaseTool]:
        return list(self._tools.values())

    def export_schemas(self) -> list[dict[str, Any]]:
        return [t.json_schema() for t in self._tools.values()]

    async def invoke(
        self,
        name: str,
        raw_args: dict[str, Any],
        ctx: ToolContext,
        *,
        confirmed: bool = False,
    ) -> ToolResult:
        tool = self._tools.get(name)
        if tool is None:
            return ToolResult(
                ok=False,
                error_code="UNKNOWN_TOOL",
                error_message=f"Unknown tool '{name}'.",
                summary_for_model=f"Error UNKNOWN_TOOL: '{name}' is not a registered tool.",
            )

        if ctx.role not in tool.allowed_roles:
            return ToolResult(
                ok=False,
                error_code="FORBIDDEN",
                error_message="Your role is not permitted to use this tool.",
                summary_for_model="Error FORBIDDEN: not permitted.",
            )

        try:
            parsed = tool.input_model.model_validate(raw_args)
        except ValidationError as exc:
            return ToolResult(
                ok=False,
                error_code="VALIDATION_ERROR",
                error_message=str(exc),
                summary_for_model=f"Error VALIDATION_ERROR: invalid arguments ({exc.error_count()} issue(s)).",
            )

        # Allow-list check: profile-acting tools cannot act on unseen profile_ids (except direct get_profile/check_availability when user supplies id? No, enforce if requires_seen_profile=True)
        if tool.requires_seen_profile:
            pid = getattr(parsed, "profile_id", None)
            pids = getattr(parsed, "profile_ids", None)
            check_ids = ([pid] if pid else []) + (list(pids) if pids else [])
            if ctx.seen_profile_ids and any(x not in ctx.seen_profile_ids for x in check_ids):
                return ToolResult(
                    ok=False,
                    error_code="UNSEEN_PROFILE_ID",
                    error_message="Profile ID was not returned in this session.",
                    summary_for_model="Error UNSEEN_PROFILE_ID: you can only act on profile IDs observed in this session.",
                )

        if tool.side_effect and not confirmed:
            return ToolResult(
                ok=False,
                error_code="CONFIRMATION_REQUIRED",
                error_message="This action requires explicit user confirmation.",
                summary_for_model="Confirmation required before executing side-effect tool.",
            )

        try:
            return await asyncio.wait_for(tool.execute(ctx, parsed), timeout=tool.timeout_s)
        except asyncio.TimeoutError:
            return ToolResult(
                ok=False,
                error_code="TOOL_TIMEOUT",
                error_message=f"Tool '{name}' timed out after {tool.timeout_s}s.",
                summary_for_model=f"Error TOOL_TIMEOUT: {name} timed out.",
            )
        except Exception as exc:
            return ToolResult(
                ok=False,
                error_code="TOOL_ERROR",
                error_message=str(exc)[:200],
                summary_for_model=f"Error TOOL_ERROR: {name} failed.",
            )
