import { NextRequest } from "next/server";
import crypto from "crypto";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (request: NextRequest, ctx, routeParams) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const { id } = await routeParams!.params;

  const problem = await prisma.problem.findUnique({ where: { id }, select: { submitterId: true } });
  if (!problem) return apiError("NOT_FOUND", "Problem not found", 404, ctx.requestId);
  const isOwner = problem.submitterId === session.sub;
  const isAdmin = session.role === "admin";
  let isCollaborator = false;
  if (!isOwner && !isAdmin) {
    const collab = await prisma.challengeCollaborator.findFirst({
      where: {
        problemId: id,
        userId: session.sub,
        status: "accepted",
      },
    });
    isCollaborator = Boolean(collab);
  }
  if (!isOwner && !isAdmin && !isCollaborator) {
    return apiError("FORBIDDEN", "Only the problem owner, admin, or authorized collaborator can view matches", 403, ctx.requestId);
  }

  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));
  const limit = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 20)));

  const [matches, total] = await Promise.all([
    prisma.match.findMany({
      where: { problemId: id },
      orderBy: [{ score: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.match.count({ where: { problemId: id } }),
  ]);

  const rIds = matches.filter((m) => m.profileType === "researcher").map((m) => m.profileId);
  const eIds = matches.filter((m) => m.profileType === "expert").map((m) => m.profileId);

  const [researchers, experts] = await Promise.all([
    rIds.length
      ? prisma.researcherProfile.findMany({
          where: { id: { in: rIds } },
          include: {
            user: { select: { fullName: true, deletedAt: true } },
            institution: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    eIds.length
      ? prisma.expertProfile.findMany({
          where: { id: { in: eIds } },
          include: {
            user: { select: { fullName: true, deletedAt: true } },
            institution: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const rMap = new Map(researchers.map((r) => [r.id, r]));
  const eMap = new Map(experts.map((e) => [e.id, e]));

  const items = matches
    .map((m) => {
      const prof = m.profileType === "researcher" ? rMap.get(m.profileId) : eMap.get(m.profileId);
      const isDiscoverable = Boolean(prof && prof.discoverable && !prof.user.deletedAt);
      if (!isDiscoverable) {
        return null;
      }
      return {
        id: m.id,
        problemId: m.problemId,
        profileId: m.profileId,
        profileType: m.profileType,
        displayName: prof?.user.fullName ?? "Collaborator",
        title:
          m.profileType === "researcher"
            ? (prof as (typeof researchers)[number])?.title
            : (prof as (typeof experts)[number])?.jobTitle,
        institutionName: prof?.institution?.name ?? null,
        availability: prof?.availability ?? "open",
        score: m.score,
        scoreBreakdown: m.scoreBreakdown,
        rationale: m.rationale,
        evidence: m.evidence,
        explanationStatus: m.explanationStatus,
        pipelineVersion: m.pipelineVersion,
        generatedAt: m.updatedAt,
        expiresAt: m.expiresAt,
        rankAtCreation: m.rankAtCreation,
        status: m.status,
      };
    })
    .filter(Boolean);

  let impressionId: string | null = null;
  if (items.length > 0) {
    const userHash = crypto.createHash("sha256").update(`imp:${session.sub}`).digest("hex").slice(0, 16);
    const imp = await prisma.rankingImpression.create({
      data: {
        problemId: id,
        userHash,
        runId: ctx.requestId,
        surface: "matches_tab",
        rankerVersion: (items[0] as { pipelineVersion?: string | null })?.pipelineVersion ?? "baseline_v1.0",
        source: "real",
        items: items.map((it, idx) => ({
          profile_id: (it as { profileId: string }).profileId,
          profile_type: (it as { profileType: string }).profileType,
          position: idx + 1,
          baseline_score: (it as { score: number }).score,
          features: ((it as { scoreBreakdown?: { components?: Record<string, unknown> } }).scoreBreakdown?.components ?? {}) as object,
          exploration_flag: false,
        })),
      },
    });
    impressionId = imp.id;
  }

  return apiSuccess({ items, total, page, limit, impressionId }, ctx.requestId);
});
