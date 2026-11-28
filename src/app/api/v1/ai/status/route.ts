import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
}

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);

  const baseUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
  let readyPayload: Record<string, unknown> = { status: "unavailable", models_loaded: false };

  try {
    const res = await fetch(`${baseUrl}/ready`, { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      readyPayload = (await res.json()) as Record<string, unknown>;
    }
  } catch {
    readyPayload = { status: "unavailable", models_loaded: false };
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const [recentRequests, hourLatencies] = await Promise.all([
    prisma.aiRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        endpoint: true,
        model: true,
        latencyMs: true,
        tokensIn: true,
        status: true,
        error: true,
        createdAt: true,
      },
    }),
    prisma.aiRequest.findMany({
      where: { createdAt: { gte: oneHourAgo }, latencyMs: { not: null } },
      select: { latencyMs: true },
      orderBy: { latencyMs: "asc" },
    }),
  ]);

  const latValues = hourLatencies
    .map((r) => r.latencyMs)
    .filter((v): v is number => typeof v === "number");

  return apiSuccess(
    {
      ready: readyPayload,
      recentRequests,
      lastHourMetrics: {
        count: latValues.length,
        p50Ms: percentile(latValues, 50),
        p95Ms: percentile(latValues, 95),
      },
    },
    ctx.requestId
  );
});
