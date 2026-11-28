import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const session = requireRole(ctx.session, ["researcher", "expert", "admin"]);

  let profileId: string | null = null;
  if (session.role === "researcher") {
    const rp = await prisma.researcherProfile.findUnique({ where: { userId: session.sub }, select: { id: true } });
    profileId = rp?.id ?? null;
  } else if (session.role === "expert") {
    const ep = await prisma.expertProfile.findUnique({ where: { userId: session.sub }, select: { id: true } });
    profileId = ep?.id ?? null;
  }

  if (!profileId) {
    return apiSuccess({ items: [] }, ctx.requestId);
  }

  const matches = await prisma.match.findMany({
    where: {
      profileId,
      status: { not: "expired" },
    },
    include: {
      problem: {
        select: {
          id: true,
          title: true,
          description: true,
          urgency: true,
          domain: { select: { name: true, slug: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  // Never expose other candidates or raw scores of others
  const items = matches.map((m) => ({
    id: m.id,
    status: m.status,
    problem: m.problem,
    rationale: m.rationale,
    evidence: m.evidence,
    explanationStatus: m.explanationStatus,
    createdAt: m.createdAt,
  }));

  return apiSuccess({ items }, ctx.requestId);
});
