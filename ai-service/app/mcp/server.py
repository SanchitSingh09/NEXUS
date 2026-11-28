"""Phase 12.C3 Model Context Protocol (MCP) Server (Read-Only + Draft/Queue with Kill Switch)."""

from __future__ import annotations

import os
from typing import Any

from pydantic import BaseModel

MCP_SPEC_VERSION = "2025-03-26"

STATIC_TOOLS = [
    {"name": "search_profiles", "description": "Search public, discoverable researcher and expert profiles.", "read_only": True},
    {"name": "get_problem", "description": "Get a public problem or the authenticated user's own problem.", "read_only": True},
    {"name": "find_similar_problems", "description": "Find public problems similar to a query.", "read_only": True},
    {"name": "list_domains", "description": "List the 12 NEXUS societal challenge domains.", "read_only": True},
    {"name": "get_sdg_info", "description": "Get UN SDG metadata.", "read_only": True},
    {"name": "draft_problem", "description": "Create a problem draft (never submits).", "read_only": False},
    {"name": "request_match_run", "description": "Queue a match run for the user's own problem.", "read_only": False},
]

FORBIDDEN_MCP_ACTIONS = {"send_invitation", "contact_user", "change_visibility", "delete_problem"}


class MCPCallRequest(BaseModel):
    tool: str
    args: dict[str, Any] = {}
    user_id: str | None = None
    scopes: list[str] = []


class NexusMCPServer:
    def __init__(self, enabled: bool | None = None) -> None:
        self.enabled = enabled if enabled is not None else os.getenv("MCP_ENABLED", "false").lower() == "true"
        self.audit_events: list[dict[str, Any]] = []

    def list_tools(self) -> list[dict[str, Any]]:
        if not self.enabled:
            return []
        return list(STATIC_TOOLS)

    def call_tool(self, req: MCPCallRequest, data_provider: dict[str, Any] | None = None) -> dict[str, Any]:
        if not self.enabled:
            raise PermissionError("MCP server is disabled (MCP_ENABLED=false)")
        if req.tool in FORBIDDEN_MCP_ACTIONS:
            raise PermissionError(f"Tool {req.tool} is forbidden on MCP")
        allowed_names = {t["name"] for t in STATIC_TOOLS}
        if req.tool not in allowed_names:
            raise ValueError(f"Unknown MCP tool: {req.tool}")

        if req.tool in ("draft_problem", "request_match_run") and not req.user_id:
            raise PermissionError("Authenticated user_id required for write/queue MCP tools")

        self.audit_events.append({"tool": req.tool, "user_id": req.user_id or "anon", "spec": MCP_SPEC_VERSION})

        # Wrap outputs as untrusted data, strip any email/phone
        provider = data_provider or {}
        if req.tool == "list_domains":
            return {"data": provider.get("domains", ["clean-water-sanitation", "renewable-energy"]), "as_data": True}
        if req.tool == "search_profiles":
            profiles = [p for p in provider.get("profiles", []) if p.get("discoverable", True)]
            safe_profiles = [{k: v for k, v in p.items() if k not in ("email", "phone", "contact")} for p in profiles]
            return {"data": safe_profiles, "as_data": True}
        if req.tool == "get_problem":
            prob = provider.get("problem") or {"id": req.args.get("problem_id"), "visibility": "public"}
            if prob.get("visibility") == "private" and prob.get("owner_id") != req.user_id:
                raise PermissionError("Cannot access another user's private problem via MCP")
            return {"data": prob, "as_data": True}
        if req.tool == "draft_problem":
            return {"status": "draft_created", "requires_confirmation": True, "title": str(req.args.get("title", ""))[:120]}
        if req.tool == "request_match_run":
            return {"status": "queued", "problem_id": req.args.get("problem_id")}
        return {"data": [], "as_data": True}
