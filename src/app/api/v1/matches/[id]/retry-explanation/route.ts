import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

// In-process idempotency guard to prevent simultaneous duplicate retries for the same match
const IN_FLIGHT_RETRIES = new Set<string>();

export const POST = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id: matchId } = await routeParams!.params;

    const match = await prisma.match.findUnique({
      where: { id: matchId },
      include: {
        problem: {
          select: { id: true, submitterId: true },
        },
      },
    });
    if (!match) return apiError("NOT_FOUND", "Match not found", 404, ctx.requestId);
    if (session.role !== "admin" && match.problem.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "Only the problem owner or admin can retry explanations", 403, ctx.requestId);
    }

    if (match.explanationStatus === "low_evidence") {
      return apiError(
        "NON_RETRYABLE",
        "Insufficient verified evidence exists for this candidate; retrying cannot invent missing evidence.",
        409,
        ctx.requestId
      );
    }

    const existingRationale = (match.rationale as Record<string, unknown> | null) ?? {};
    if (existingRationale.retryable === false && existingRationale.error_category === "PROVIDER_QUOTA_EXHAUSTED") {
      return apiError(
        "PROVIDER_QUOTA_EXHAUSTED",
        "AI explanation quota is currently exhausted. Existing candidate match and evidence are preserved.",
        429,
        ctx.requestId
      );
    }

    if (typeof existingRationale.next_retry_at === "string") {
      const nextRetryMs = Date.parse(existingRationale.next_retry_at);
      if (Number.isFinite(nextRetryMs) && nextRetryMs > Date.now() && match.explanationStatus === "generation_failed") {
        const waitSec = Math.ceil((nextRetryMs - Date.now()) / 1000);
        return apiError(
          "RETRY_COOLDOWN",
          `Please wait ${waitSec}s before retrying this explanation.`,
          429,
          ctx.requestId
        );
      }
    }

    if (IN_FLIGHT_RETRIES.has(matchId)) {
      return apiError("RETRY_IN_PROGRESS", "Explanation retry is already in progress for this candidate.", 409, ctx.requestId);
    }

    IN_FLIGHT_RETRIES.add(matchId);
    try {
      const resp = await fetch(`${AI_URL}/ai/v1/match/explain`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": AI_SECRET,
          "X-Request-ID": ctx.requestId,
        },
        body: JSON.stringify({
          problem_id: match.problemId,
          profile_id: match.profileId,
          profile_type: match.profileType,
          match_id: match.id,
          force_refresh: match.explanationStatus === "generation_failed",
        }),
        signal: AbortSignal.timeout(35_000),
      });

      const payload = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
      if (!resp.ok || !payload) {
        return apiError(
          "AI_UNAVAILABLE",
          "Match explanation temporarily unavailable. Existing candidate data is preserved.",
          503,
          ctx.requestId
        );
      }

      return apiSuccess(
        {
          matchId: match.id,
          explanationStatus: payload.explanation_status,
          rationale: payload.rationale,
          evidence: payload.evidence,
          errorCategory: payload.error_category ?? null,
          retryable: payload.retryable ?? true,
          nextRetryAt: payload.next_retry_at ?? null,
        },
        ctx.requestId
      );
    } catch {
      return apiError(
        "AI_UNAVAILABLE",
        "Match explanation temporarily unavailable. Existing candidate data is preserved.",
        503,
        ctx.requestId
      );
    } finally {
      IN_FLIGHT_RETRIES.delete(matchId);
    }
  },
  { requireCsrf: true }
);
