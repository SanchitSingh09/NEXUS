import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const ResolveModerationSchema = z
  .object({
    id: z.string().min(1),
    status: z.enum(["in_review", "resolved", "dismissed"]),
    resolution: z.enum(["approved", "edited", "removed", "warned", "suspended"]).optional(),
    notes: z.string().max(500).optional(),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  const [queue, contests, reports] = await Promise.all([
    prisma.moderationItem.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.matchContest.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.userReport.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  return apiSuccess({ queue, contests, reports }, ctx.requestId);
});

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["admin"]);
    const body = await request.json();
    const parsed = ResolveModerationSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid moderation update", 400, ctx.requestId, parsed.error.flatten());
    }

    const updated = await prisma.moderationItem.update({
      where: { id: parsed.data.id },
      data: {
        status: parsed.data.status,
        resolution: parsed.data.resolution,
        notes: parsed.data.notes,
        assignedTo: session.sub,
        resolvedAt: parsed.data.status === "resolved" || parsed.data.status === "dismissed" ? new Date() : null,
      },
    });

    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
