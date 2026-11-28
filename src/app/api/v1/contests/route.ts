import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const CreateContestSchema = z
  .object({
    matchId: z.string().min(1).max(120).optional(),
    teamProposalId: z.string().min(1).max(120).optional(),
    reasonCode: z.enum([
      "irrelevant_expertise",
      "outdated_profile",
      "missing_citation",
      "fairness_concern",
      "other",
    ]),
    description: z.string().min(5).max(1000),
  })
  .strict()
  .refine((d) => Boolean(d.matchId || d.teamProposalId), {
    message: "matchId or teamProposalId is required",
  });

const ResolveContestSchema = z
  .object({
    contestId: z.string().min(1),
    status: z.enum(["reviewed", "upheld", "overturned"]),
    reviewerNote: z.string().max(500).optional(),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const where = session.role === "admin" ? {} : { userId: session.sub };
  const contests = await prisma.matchContest.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return apiSuccess(contests, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = CreateContestSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid contest payload", 400, ctx.requestId, parsed.error.flatten());
    }

    const result = await prisma.$transaction(async (tx) => {
      const contest = await tx.matchContest.create({
        data: {
          matchId: parsed.data.matchId,
          teamProposalId: parsed.data.teamProposalId,
          userId: session.sub,
          reasonCode: parsed.data.reasonCode,
          description: parsed.data.description,
          status: "open",
        },
      });
      await tx.moderationItem.create({
        data: {
          entityType: parsed.data.matchId ? "match" : "team_proposal",
          entityId: parsed.data.matchId || parsed.data.teamProposalId || contest.id,
          reasonCode: `CONTEST_${parsed.data.reasonCode.toUpperCase()}`,
          source: "user_report",
          status: "open",
          notes: parsed.data.description.slice(0, 240),
        },
      });
      return contest;
    });

    return apiSuccess(result, ctx.requestId, 201);
  },
  { requireCsrf: true }
);

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["admin"]);
    const body = await request.json();
    const parsed = ResolveContestSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid resolution payload", 400, ctx.requestId, parsed.error.flatten());
    }

    const updated = await prisma.matchContest.update({
      where: { id: parsed.data.contestId },
      data: {
        status: parsed.data.status,
        reviewerId: session.sub,
        reviewerNote: parsed.data.reviewerNote,
        resolvedAt: new Date(),
      },
    });
    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
