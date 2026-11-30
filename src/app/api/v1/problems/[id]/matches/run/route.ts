import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const { id } = await routeParams!.params;

    const problem = await prisma.problem.findUnique({ where: { id } });
    if (!problem) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
    const isOwner = problem.submitterId === session.sub;
    const isAdmin = session.role === "admin";
    let isEditor = false;
    if (!isOwner && !isAdmin) {
      const collab = await prisma.challengeCollaborator.findFirst({
        where: {
          problemId: id,
          userId: session.sub,
          status: "accepted",
          permissionLevel: "edit",
        },
      });
      isEditor = Boolean(collab);
    }
    if (!isOwner && !isAdmin && !isEditor) {
      return apiError("FORBIDDEN", "Only the problem owner, admin, or editor collaborator can run matching", 403, ctx.requestId);
    }

    // Rate limit: 5/hr per problem, 20/day per user (admin exempt)
    if (session.role !== "admin") {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const [probCount, userCount] = await Promise.all([
        prisma.matchRun.count({ where: { problemId: id, startedAt: { gte: oneHourAgo } } }),
        prisma.matchRun.count({ where: { requestedBy: session.sub, startedAt: { gte: oneDayAgo } } }),
      ]);
      if (probCount >= 5) {
        return apiError("RATE_LIMITED", "Rate limit: max 5 match runs per hour per problem", 429, ctx.requestId);
      }
      if (userCount >= 20) {
        return apiError("RATE_LIMITED", "Rate limit: max 20 match runs per day per user", 429, ctx.requestId);
      }
    }

    const body = await request.json().catch(() => ({}));
    const idempotencyKey = request.headers.get("x-idempotency-key") || undefined;

    try {
      const resp = await fetch(`${AI_URL}/ai/v1/match/run`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": AI_SECRET,
          "X-Request-ID": ctx.requestId,
          ...(idempotencyKey ? { "X-Idempotency-Key": idempotencyKey } : {}),
        },
        body: JSON.stringify({
          problem_id: id,
          requested_by: session.sub,
          k: typeof body.k === "number" ? body.k : 8,
          filters: body.filters ?? {},
          force_refresh: Boolean(body.force_refresh),
          rerank_strategy: body.rerank_strategy ?? undefined,
          generation_variant: body.generation_variant ?? "g1",
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        return apiError(
          "AI_UNAVAILABLE",
          errBody.message || "Matching service unavailable",
          503,
          ctx.requestId
        );
      }

      const data = await resp.json();
      return apiSuccess(
        {
          run_id: data.run_id,
          stream_url: `/api/v1/problems/${id}/matches/run/${data.run_id}/stream`,
          poll_url: `/api/v1/problems/${id}/matches/run/${data.run_id}`,
        },
        ctx.requestId,
        202
      );
    } catch {
      return apiError(
        "AI_UNAVAILABLE",
        "AI matching service is temporarily unavailable. Showing existing scores only.",
        503,
        ctx.requestId
      );
    }
  },
  { requireCsrf: true }
);
