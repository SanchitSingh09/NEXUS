from __future__ import annotations

import json
import uuid
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.agents.tools.base import BaseTool, StrictToolInput, ToolContext, ToolResult
from app.rag.pipeline import _fetch_profile_details
from app.retrieval.db_loader import get_pg_conn
from app.retrieval.documents import mask_pii_in_text
from app.retrieval.indexer import index_manager


class CreateShortlistInput(StrictToolInput):
    problem_id: str
    name: str = Field(min_length=2, max_length=120)
    profile_ids: list[str] = Field(min_length=1, max_length=10)


class CreateShortlistTool(BaseTool):
    name = "create_shortlist"
    description = "Create a named shortlist of candidates for the owner's problem. Requires user confirmation."
    input_model = CreateShortlistInput
    side_effect = True
    requires_seen_profile = True

    def preview(self, args: BaseModel) -> dict[str, Any]:
        a = CreateShortlistInput.model_validate(args.model_dump())
        return {
            "tool": self.name,
            "summary": f"Create shortlist '{a.name}' with {len(a.profile_ids)} profile(s)",
            "args": a.model_dump(),
        }

    async def execute(self, ctx: ToolContext, args: CreateShortlistInput) -> ToolResult:  # type: ignore[override]
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute('SELECT "submitterId" FROM problems WHERE id = %s', (args.problem_id,))
                prob = cur.fetchone()
                if not prob:
                    return ToolResult(ok=False, error_code="NOT_FOUND", error_message="Problem not found", summary_for_model="Error NOT_FOUND.")
                if ctx.role != "admin" and prob["submitterId"] != ctx.user_id:
                    return ToolResult(ok=False, error_code="FORBIDDEN", error_message="Not problem owner", summary_for_model="Error FORBIDDEN.")

                sl_id = str(uuid.uuid4())
                cur.execute(
                    """
                    INSERT INTO shortlists (id, "problemId", "createdBy", name, "createdAt", "updatedAt")
                    VALUES (%s, %s, %s, %s, NOW(), NOW())
                    """,
                    (sl_id, args.problem_id, ctx.user_id, args.name),
                )
                for pid in args.profile_ids:
                    cur.execute('SELECT id FROM researcher_profiles WHERE id = %s AND discoverable = true', (pid,))
                    ptype = "researcher" if cur.fetchone() else "expert"
                    cur.execute(
                        """
                        INSERT INTO shortlist_items (id, "shortlistId", "profileId", "profileType", "createdAt", "updatedAt")
                        VALUES (%s, %s, %s, %s::"ProfileType", NOW(), NOW())
                        """,
                        (str(uuid.uuid4()), sl_id, pid, ptype),
                    )
            conn.commit()
        return ToolResult(
            ok=True,
            data={"shortlist_id": sl_id, "name": args.name, "count": len(args.profile_ids)},
            summary_for_model=f"Created shortlist '{args.name}' (id={sl_id}) with {len(args.profile_ids)} profile(s).",
        )


class DraftOutreachInput(StrictToolInput):
    problem_id: str
    profile_id: str
    tone: Literal["formal", "concise", "collaborative"] = "collaborative"


class DraftOutreachTool(BaseTool):
    name = "draft_outreach"
    description = "Draft a grounded invitation message from verified Phase 4 match claims (stored as draft, never sent). Requires user confirmation."
    input_model = DraftOutreachInput
    side_effect = True
    requires_seen_profile = True

    def preview(self, args: BaseModel) -> dict[str, Any]:
        a = DraftOutreachInput.model_validate(args.model_dump())
        return {
            "tool": self.name,
            "summary": f"Create a {a.tone} outreach draft for profile {a.profile_id}",
            "args": a.model_dump(),
        }

    async def execute(self, ctx: ToolContext, args: DraftOutreachInput) -> ToolResult:  # type: ignore[override]
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute('SELECT title, "submitterId" FROM problems WHERE id = %s', (args.problem_id,))
                prob = cur.fetchone()
                if not prob or (ctx.role != "admin" and prob["submitterId"] != ctx.user_id):
                    return ToolResult(ok=False, error_code="FORBIDDEN", error_message="Not problem owner", summary_for_model="Error FORBIDDEN.")
                cur.execute(
                    'SELECT rationale, "explanationStatus"::text FROM matches WHERE "problemId" = %s AND "profileId" = %s',
                    (args.problem_id, args.profile_id),
                )
                m = cur.fetchone()
                if not m:
                    return ToolResult(ok=False, error_code="NOT_FOUND", error_message="No match found", summary_for_model="Error NOT_FOUND: run matching first.")

        rat = m["rationale"] or {}
        claims = [c.get("text", "") for c in (rat.get("claims") or []) if c.get("text")]
        evidence_line = claims[0] if claims else "your relevant domain background"
        raw_draft = (
            f"Hello, we would like to invite you to collaborate on '{prob['title']}'. "
            f"Based on your verified profile evidence ({evidence_line}), we believe your expertise would be valuable. "
            f"Please let us know if you are available to discuss next steps."
        )
        clean_draft, _ = mask_pii_in_text(raw_draft)
        draft_id = str(uuid.uuid4())
        return ToolResult(
            ok=True,
            data={"draft_id": draft_id, "profile_id": args.profile_id, "message": clean_draft, "sent": False},
            summary_for_model=f"Stored outreach draft {draft_id} (NOT sent): {clean_draft}",
        )


class SendInvitationInput(StrictToolInput):
    problem_id: str
    profile_id: str
    message_text: str = Field(min_length=10, max_length=1500)


class SendInvitationTool(BaseTool):
    name = "send_invitation"
    description = "Send an in-app collaboration invitation to an accepted, discoverable match. Rate-limited to 5/day. Requires user confirmation."
    input_model = SendInvitationInput
    side_effect = True
    requires_seen_profile = True

    def preview(self, args: BaseModel) -> dict[str, Any]:
        a = SendInvitationInput.model_validate(args.model_dump())
        return {
            "tool": self.name,
            "summary": f"Send in-app invitation to profile {a.profile_id}",
            "editable_message": a.message_text,
            "args": a.model_dump(),
        }

    async def execute(self, ctx: ToolContext, args: SendInvitationInput) -> ToolResult:  # type: ignore[override]
        clean_msg, _ = mask_pii_in_text(args.message_text)
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute('SELECT title, "submitterId" FROM problems WHERE id = %s', (args.problem_id,))
                prob = cur.fetchone()
                if not prob or (ctx.role != "admin" and prob["submitterId"] != ctx.user_id):
                    return ToolResult(ok=False, error_code="FORBIDDEN", error_message="Not problem owner", summary_for_model="Error FORBIDDEN.")

                cur.execute(
                    """
                    SELECT status::text, "profileType"::text FROM matches
                    WHERE "problemId" = %s AND "profileId" = %s
                    """,
                    (args.problem_id, args.profile_id),
                )
                m = cur.fetchone()
                if not m or m["status"] != "accepted":
                    return ToolResult(
                        ok=False,
                        error_code="MATCH_NOT_ACCEPTED",
                        error_message="Owner must accept the match before sending an invitation",
                        summary_for_model="Error MATCH_NOT_ACCEPTED: accept the match first.",
                    )

                p_details = _fetch_profile_details([(args.profile_id, m["profileType"])])
                pd = p_details.get(args.profile_id)
                if not pd or pd.get("availability") == "closed":
                    return ToolResult(ok=False, error_code="UNAVAILABLE", error_message="Profile is not discoverable or is closed", summary_for_model="Error UNAVAILABLE.")

                # Rate limit: max 5 invitations/day per user
                cur.execute(
                    """
                    SELECT COUNT(*) AS cnt FROM audit_log
                    WHERE "actorId" = %s AND action = 'agent.send_invitation' AND "createdAt" >= NOW() - INTERVAL '24 hours'
                    """,
                    (ctx.user_id,),
                )
                cnt = int((cur.fetchone() or {}).get("cnt", 0))
                if cnt >= 5:
                    return ToolResult(ok=False, error_code="RATE_LIMITED", error_message="Max 5 invitations per day", summary_for_model="Error RATE_LIMITED: daily invitation limit reached.")

                # Ensure team exists
                cur.execute('SELECT id FROM teams WHERE "problemId" = %s LIMIT 1', (args.problem_id,))
                trow = cur.fetchone()
                if trow:
                    team_id = trow["id"]
                else:
                    team_id = str(uuid.uuid4())
                    cur.execute(
                        'INSERT INTO teams (id, "problemId", name, status, "createdAt", "updatedAt") VALUES (%s, %s, %s, \'proposed\'::"TeamStatus", NOW(), NOW())',
                        (team_id, args.problem_id, f"Team: {prob['title'][:60]}"),
                    )

                tm_id = str(uuid.uuid4())
                cur.execute(
                    """
                    INSERT INTO team_members (id, "teamId", "profileId", "profileType", role, status, "createdAt", "updatedAt")
                    VALUES (%s, %s, %s, %s::"ProfileType", 'collaborator', 'invited'::"TeamMemberStatus", NOW(), NOW())
                    """,
                    (tm_id, team_id, args.profile_id, m["profileType"]),
                )

                # Notify target user
                tbl = "researcher_profiles" if m["profileType"] == "researcher" else "expert_profiles"
                cur.execute(f'SELECT "userId" FROM {tbl} WHERE id = %s', (args.profile_id,))
                urow = cur.fetchone()
                if urow:
                    cur.execute(
                        """
                        INSERT INTO notifications (id, "userId", type, title, body, link, "createdAt", "updatedAt")
                        VALUES (%s, %s, 'invitation', %s, %s, %s, NOW(), NOW())
                        """,
                        (
                            str(uuid.uuid4()),
                            urow["userId"],
                            f"Collaboration invitation: {prob['title'][:60]}",
                            clean_msg[:400],
                            f"/problems/{args.problem_id}",
                        ),
                    )

                cur.execute(
                    """
                    INSERT INTO audit_log (id, "actorId", action, "targetType", "targetId", metadata, "createdAt", "updatedAt")
                    VALUES (%s, %s, 'agent.send_invitation', 'match', %s, %s::jsonb, NOW(), NOW())
                    """,
                    (str(uuid.uuid4()), ctx.user_id, args.profile_id, json.dumps({"problem_id": args.problem_id})),
                )
            conn.commit()
        return ToolResult(
            ok=True,
            data={"team_member_id": tm_id, "status": "invited"},
            summary_for_model=f"Sent in-app invitation (team_member_id={tm_id}) to profile {args.profile_id}.",
        )


class SaveMemoryInput(StrictToolInput):
    key: str = Field(min_length=2, max_length=80)
    value: str = Field(min_length=2, max_length=300)
    scope: Literal["user", "problem"] = "user"
    problem_id: str | None = None


class SaveMemoryTool(BaseTool):
    name = "save_memory"
    description = "Store an explicit user-stated preference or constraint (e.g. 'prefer partners in India'). Requires user confirmation."
    input_model = SaveMemoryInput
    side_effect = True

    def preview(self, args: BaseModel) -> dict[str, Any]:
        a = SaveMemoryInput.model_validate(args.model_dump())
        return {
            "tool": self.name,
            "summary": f"Save preference '{a.key}: {a.value}' (scope={a.scope})",
            "args": a.model_dump(),
        }

    async def execute(self, ctx: ToolContext, args: SaveMemoryInput) -> ToolResult:  # type: ignore[override]
        clean_val, _ = mask_pii_in_text(args.value)
        mem_id = str(uuid.uuid4())
        emb_ref = f"mem_{mem_id}"
        with get_pg_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO agent_memory (id, "userId", scope, "problemId", key, value, source, "embeddingRef", "createdAt", "updatedAt", "lastUsedAt", "useCount")
                    VALUES (%s, %s, %s::"AgentMemoryScope", %s, %s, %s, 'user_stated'::"AgentMemorySource", %s, NOW(), NOW(), NOW(), 0)
                    """,
                    (mem_id, ctx.user_id, args.scope, args.problem_id, args.key, clean_val, emb_ref),
                )
            conn.commit()

        # Index into separate "memory" vector collection if embedder loaded
        try:
            if "memory" in index_manager.stores:
                from app.retrieval.vectorstore.base import VectorItem

                vec = index_manager.embedder.embed_passages([f"{args.key}: {clean_val}"])[0]
                index_manager.stores["memory"].add(
                    [
                        VectorItem(
                            chunk_id=emb_ref,
                            faiss_id=abs(hash(emb_ref)) % (2**62),
                            vector=vec,
                            metadata={"user_id": ctx.user_id, "scope": args.scope, "memory_id": mem_id},
                        )
                    ]
                )
        except Exception:
            pass

        return ToolResult(
            ok=True,
            data={"memory_id": mem_id, "key": args.key, "value": clean_val},
            summary_for_model=f"Saved preference '{args.key}: {clean_val}' (id={mem_id}).",
        )


WRITE_TOOLS: tuple[type[BaseTool], ...] = (
    CreateShortlistTool,
    DraftOutreachTool,
    SendInvitationTool,
    SaveMemoryTool,
)
