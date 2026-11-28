import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  try {
    const resp = await callAssistantAi("/learning/status");
    if (resp.ok) return apiSuccess(await resp.json(), ctx.requestId);
  } catch {
    // Fallback
  }
  return apiError("AI_UNAVAILABLE", "Learning service unavailable", 503, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["admin"]);
    const body = await request.json();
    const action = body.action as string;

    if (action === "simulate") {
      const resp = await callAssistantAi("/learning/simulate", {
        method: "POST",
        body: { problems: body.problems ?? 120, seed: body.seed ?? 7, noise_only: Boolean(body.noise_only) },
        timeoutMs: 30000,
      });
      return apiSuccess(await resp.json(), ctx.requestId);
    }
    if (action === "train") {
      const resp = await callAssistantAi("/learning/train", {
        method: "POST",
        body: { source: body.source ?? "synthetic" },
        timeoutMs: 60000,
      });
      return apiSuccess(await resp.json(), ctx.requestId);
    }
    if (action === "promote") {
      const resp = await callAssistantAi(`/learning/models/${body.modelId}/promote`, {
        method: "POST",
        body: { reviewer_note: body.reviewerNote ?? "" },
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        return apiError("GATES_FAILED", err.message || "Promotion blocked by gates", 400, ctx.requestId);
      }
      return apiSuccess(await resp.json(), ctx.requestId);
    }
    if (action === "rollback") {
      const resp = await callAssistantAi("/learning/rollback", { method: "POST" });
      return apiSuccess(await resp.json(), ctx.requestId);
    }

    return apiError("VALIDATION_ERROR", "Unknown learning action", 400, ctx.requestId);
  },
  { requireCsrf: true }
);
