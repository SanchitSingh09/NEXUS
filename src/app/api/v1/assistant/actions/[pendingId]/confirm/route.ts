import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { pendingId } = await routeParams!.params;
    const body = await request.json().catch(() => ({}));
    try {
      const resp = await callAssistantAi(`/agent/actions/${pendingId}/confirm`, {
        method: "POST",
        body: { user_id: session.sub, role: session.role, edits: body.edits ?? null },
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        return apiError(err.code || "ACTION_FAILED", err.message || "Confirmation failed", resp.status, ctx.requestId);
      }
      return apiSuccess(await resp.json(), ctx.requestId);
    } catch {
      return apiError("AI_UNAVAILABLE", "Assistant unavailable", 503, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
