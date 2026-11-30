import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { apiError, apiSuccess, RequestContext, requireRole } from "@/lib/api/handler";

const AI_RATE_LIMIT_MAX = 20;
const AI_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const userBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkAiUserRateLimit(userId: string): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  let entry = userBuckets.get(userId);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + AI_RATE_LIMIT_WINDOW_MS };
    userBuckets.set(userId, entry);
  }
  entry.count += 1;
  if (entry.count > AI_RATE_LIMIT_MAX) {
    return { allowed: false, retryAfterMs: entry.resetAt - now };
  }
  return { allowed: true, retryAfterMs: 0 };
}

export async function proxyToAiService(
  _request: NextRequest,
  ctx: RequestContext,
  aiPath: string,
  payload: unknown,
  options: {
    modelLabel: string;
    extractTokensIn?: (data: Record<string, unknown>) => number | null;
  }
): Promise<NextResponse> {
  if (process.env.AI_FEATURES_ENABLED === "false") {
    return apiError(
      "AI_DISABLED",
      "AI analysis features are currently disabled.",
      503,
      ctx.requestId
    );
  }

  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);

  const limit = checkAiUserRateLimit(session.sub);
  if (!limit.allowed) {
    return apiError(
      "RATE_LIMITED",
      "AI rate limit exceeded (20 requests/minute). Please wait a moment.",
      429,
      ctx.requestId,
      undefined,
      { "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) }
    );
  }

  const baseUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
  const secret = process.env.AI_SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";
  const startedAt = Date.now();

  try {
    const res = await fetch(`${baseUrl}${aiPath}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Token": secret,
        "X-Request-ID": ctx.requestId,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(65_000),
    });

    const latencyMs = Date.now() - startedAt;
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;

    if (!res.ok) {
      const errObj = json?.error as { code?: string; message?: string; details?: unknown } | undefined;
      await prisma.aiRequest.create({
        data: {
          endpoint: aiPath,
          model: options.modelLabel,
          latencyMs,
          status: res.status >= 500 ? "error" : "rejected",
          error: errObj?.code || `HTTP_${res.status}`,
          userId: session.sub,
        },
      }).catch(() => {});

      if (res.status >= 500) {
        const passthroughCodes = new Set([
          "AI_NOT_CONFIGURED",
          "AI_AUTH_ERROR",
          "AI_TIMEOUT",
          "AI_BAD_OUTPUT",
          "AI_QUOTA_EXHAUSTED",
          "AI_RATE_LIMITED",
          "AI_OVERLOADED",
        ]);
        const safeCode = errObj?.code && passthroughCodes.has(errObj.code) ? errObj.code : "AI_UNAVAILABLE";
        const safeMessage =
          errObj?.code && passthroughCodes.has(errObj.code) && errObj.message
            ? errObj.message
            : "The AI analysis service encountered an error. You can continue using the form normally.";
        return apiError(safeCode, safeMessage, res.status, ctx.requestId);
      }

      return apiError(
        errObj?.code || "AI_VALIDATION_ERROR",
        errObj?.message || "Invalid input for AI analysis.",
        res.status,
        ctx.requestId,
        errObj?.details
      );
    }

    const tokensIn = json && options.extractTokensIn ? options.extractTokensIn(json) : null;
    await prisma.aiRequest.create({
      data: {
        endpoint: aiPath,
        model: options.modelLabel,
        latencyMs,
        tokensIn,
        status: "ok",
        userId: session.sub,
      },
    }).catch(() => {});

    return apiSuccess(json, ctx.requestId);
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    await prisma.aiRequest.create({
      data: {
        endpoint: aiPath,
        model: options.modelLabel,
        latencyMs,
        status: "unavailable",
        error: err instanceof Error ? err.name : "FETCH_ERROR",
        userId: session.sub,
      },
    }).catch(() => {});

    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" ||
        err.name === "AbortError" ||
        err.message?.toLowerCase().includes("timeout") ||
        err.message?.toLowerCase().includes("aborted"));

    return apiError(
      isTimeout ? "AI_TIMEOUT" : "AI_UNAVAILABLE",
      isTimeout
        ? "The AI analysis service timed out. You can continue using the form normally or retry."
        : "The AI analysis service is temporarily unavailable. You can still submit your challenge normally.",
      isTimeout ? 504 : 503,
      ctx.requestId
    );
  }
}
