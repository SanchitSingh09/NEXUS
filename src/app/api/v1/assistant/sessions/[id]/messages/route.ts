import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id } = await routeParams!.params;
    const body = await request.json().catch(() => ({}));
    if (!body.content || typeof body.content !== "string") {
      return apiError("VALIDATION_ERROR", "Message content required", 400, ctx.requestId);
    }
    try {
      const resp = await callAssistantAi(`/agent/sessions/${id}/messages`, {
        method: "POST",
        body: {
          user_id: session.sub,
          role: session.role,
          content: body.content.slice(0, 2000),
        },
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        return apiError(err.code || "AI_UNAVAILABLE", err.message || "Assistant unavailable", resp.status, ctx.requestId);
      }
      const data = await resp.json();
      return apiSuccess(
        {
          run_id: data.run_id,
          stream_url: `/api/v1/assistant/runs/${data.run_id}/stream`,
        },
        ctx.requestId,
        202
      );
    } catch {
      return apiError("AI_UNAVAILABLE", "Assistant temporarily unavailable", 503, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
