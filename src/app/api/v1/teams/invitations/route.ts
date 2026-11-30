import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const session = requireRole(ctx.session, ["researcher", "expert", "admin"]);

  const [rp, ep] = await Promise.all([
    prisma.researcherProfile.findUnique({
      where: { userId: session.sub },
      select: { id: true },
    }),
    prisma.expertProfile.findUnique({
      where: { userId: session.sub },
      select: { id: true },
    }),
  ]);

  const profileIds: string[] = [];
  if (rp) profileIds.push(rp.id);
  if (ep) profileIds.push(ep.id);

  if (profileIds.length === 0 && session.role !== "admin") {
    return apiSuccess({ items: [] }, ctx.requestId);
  }

  const whereClause =
    session.role === "admin" && profileIds.length === 0
      ? {}
      : { profileId: { in: profileIds } };

  const members = await prisma.teamMember.findMany({
    where: whereClause,
    include: {
      team: {
        select: {
          id: true,
          name: true,
          problem: {
            select: { id: true, title: true },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const items = members.map((m) => ({
    id: m.id,
    teamId: m.teamId,
    teamName: m.team.name,
    problemId: m.team.problem.id,
    problemTitle: m.team.problem.title,
    subProblemLabel: m.subProblemLabel,
    role: m.role,
    hoursPerWeek: m.hoursPerWeek,
    startWeek: m.startWeek,
    endWeek: m.endWeek,
    status: m.status,
    createdAt: m.createdAt,
  }));

  return apiSuccess({ items }, ctx.requestId);
});
