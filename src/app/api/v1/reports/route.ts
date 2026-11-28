import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const CreateReportSchema = z
  .object({
    entityType: z.enum(["problem", "profile", "message", "match", "team_proposal"]),
    entityId: z.string().min(1).max(120),
    category: z.enum(["inaccurate_match", "harmful_content", "privacy", "bias", "other"]),
    description: z.string().min(5).max(1000),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const where = session.role === "admin" ? {} : { reporterId: session.sub };
  const reports = await prisma.userReport.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return apiSuccess(reports, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = CreateReportSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid report payload", 400, ctx.requestId, parsed.error.flatten());
    }

    const result = await prisma.$transaction(async (tx) => {
      const report = await tx.userReport.create({
        data: {
          reporterId: session.sub,
          entityType: parsed.data.entityType,
          entityId: parsed.data.entityId,
          category: parsed.data.category,
          description: parsed.data.description,
        },
      });
      const modItem = await tx.moderationItem.create({
        data: {
          entityType: parsed.data.entityType,
          entityId: parsed.data.entityId,
          reasonCode: `REPORT_${parsed.data.category.toUpperCase()}`,
          source: "user_report",
          status: "open",
          notes: parsed.data.description.slice(0, 240),
        },
      });
      return { report, moderationItemId: modItem.id };
    });

    return apiSuccess(result, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
