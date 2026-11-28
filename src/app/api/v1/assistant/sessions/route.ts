import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  try {
    const resp = await callAssistantAi(`/agent/sessions?user_id=${encodeURIComponent(session.sub)}`);
    if (!resp.ok) return apiError("AI_UNAVAILABLE", "Assistant unavailable", 503, ctx.requestId);
    return apiSuccess(await resp.json(), ctx.requestId);
  } catch {
    return apiError("AI_UNAVAILABLE", "Assistant unavailable", 503, ctx.requestId);
  }
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json().catch(() => ({}));
    try {
      const resp = await callAssistantAi("/agent/sessions", {
        method: "POST",
        body: {
          user_id: session.sub,
          problem_id: body.problem_id ?? null,
          title: body.title ?? "New Match Assistant Session",
        },
      });
      if (!resp.ok) return apiError("AI_UNAVAILABLE", "Assistant unavailable", 503, ctx.requestId);
      return apiSuccess(await resp.json(), ctx.requestId, 201);
    } catch {
      return apiError("AI_UNAVAILABLE", "Assistant unavailable", 503, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
