import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const { id } = await routeParams!.params;
  const session = ctx.session;

  const prob = await prisma.problem.findUnique({
    where: { id },
    select: { id: true, submitterId: true, visibility: true, deletedAt: true },
  });
  if (!prob || prob.deletedAt) return apiError("NOT_FOUND", "Challenge not found", 404, ctx.requestId);
  if (prob.visibility !== "public" && (!session || (session.role !== "admin" && prob.submitterId !== session.sub))) {
    return apiError("FORBIDDEN", "Access denied", 403, ctx.requestId);
  }

  const rels = await prisma.challengeRelationship.findMany({
    where: { sourceProblemId: id },
    orderBy: { updatedAt: "desc" },
    take: 10,
    include: {
      targetProblem: {
        select: {
          id: true,
          title: true,
          description: true,
          geography: true,
          visibility: true,
          submitterId: true,
          deletedAt: true,
          createdAt: true,
          domain: { select: { name: true } },
        },
      },
    },
  });

  // Never leak private targets to unauthorized users
  const authorized = rels.filter((r) => {
    const t = r.targetProblem;
    if (!t || t.deletedAt) return false;
    if (t.visibility === "public") return true;
    return Boolean(session && (session.role === "admin" || t.submitterId === session.sub));
  });

  return apiSuccess(
    authorized.map((r) => ({
      relationshipId: r.id,
      targetProblemId: r.targetProblemId,
      title: r.targetProblem.title,
      shortDescription: r.targetProblem.description.slice(0, 220),
      domain: r.targetProblem.domain?.name || null,
      geography: r.targetProblem.geography,
      relationshipType: r.relationshipType,
      reviewStatus: r.reviewStatus,
      explanation: r.explanation,
      comparisonRows: r.comparisonRows,
      createdAt: r.targetProblem.createdAt,
    })),
    ctx.requestId
  );
});
