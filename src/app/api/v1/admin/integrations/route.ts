import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, requireRole } from "@/lib/api/handler";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  const [models, routes, sources, keysCount, webhooksCount, outboxCounts] = await Promise.all([
    prisma.modelRegistry.findMany({ orderBy: { kind: "asc" } }),
    prisma.taskRoute.findMany({ orderBy: { task: "asc" } }),
    prisma.externalSource.findMany({ orderBy: { name: "asc" } }),
    prisma.apiKey.count({ where: { revokedAt: null } }),
    prisma.webhookEndpoint.count({ where: { active: true } }),
    prisma.notificationsOutbox.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  return apiSuccess(
    {
      models,
      routes,
      externalSources: sources,
      publicApi: { activeKeys: keysCount, activeWebhooks: webhooksCount },
      notificationsOutbox: outboxCounts,
      flags: {
        MCP_ENABLED: process.env.MCP_ENABLED === "true",
        BOT_ENABLED: process.env.BOT_ENABLED === "true",
        SCHOLARLY_LIVE: process.env.SCHOLARLY_LIVE === "true",
        TRACE_FULL: process.env.TRACE_FULL === "true",
      },
    },
    ctx.requestId
  );
});
