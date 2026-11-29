import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  try {
    const res = await fetch(`${AI_URL}/ai/v1/ingestion/overview`, {
      headers: { "X-Service-Token": AI_SECRET, "X-Request-ID": ctx.requestId },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return apiError("AI_UNAVAILABLE", "Could not fetch ingestion overview.", 503, ctx.requestId);
    }
    const data = await res.json();
    return apiSuccess(data, ctx.requestId);
  } catch {
    return apiError("AI_UNAVAILABLE", "AI service unreachable.", 503, ctx.requestId);
  }
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    requireRole(ctx.session, ["admin"]);
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "run");

    let targetPath = "/ai/v1/ingestion/run";
    let payload: unknown = {
      target_works: typeof body.target_works === "number" ? body.target_works : 100,
      verify_crossref_sample: 15,
      verify_ror_sample: 10,
      rebuild_index: true,
    };

    if (action === "pause" && body.job_id) {
      targetPath = `/ai/v1/ingestion/${encodeURIComponent(String(body.job_id))}/pause`;
      payload = {};
    } else if (action === "resume" && body.job_id) {
      targetPath = `/ai/v1/ingestion/${encodeURIComponent(String(body.job_id))}/resume`;
      payload = {};
    } else if (action === "rebuild_index") {
      targetPath = "/ai/v1/search/rebuild?collection=profiles";
      payload = {};
    }

    try {
      const res = await fetch(`${AI_URL}${targetPath}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": AI_SECRET,
          "X-Request-ID": ctx.requestId,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        return apiError("INGESTION_ERROR", "Ingestion action failed.", res.status, ctx.requestId);
      }
      const data = await res.json();
      return apiSuccess(data, ctx.requestId);
    } catch {
      return apiError("AI_UNAVAILABLE", "AI service unreachable.", 503, ctx.requestId);
    }
  },
  { requireCsrf: true }
);
