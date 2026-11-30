import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/db";
import { profilesRepository } from "@/lib/repositories/profiles.repository";
import { withApiHandler, apiSuccess, apiError, requireOwnership } from "@/lib/api/handler";
import { evaluateProfileCompleteness, extractProfileMatchKeywords } from "@/lib/research/profile-foundation";

export const runtime = "nodejs";

const UpdateExpertSchema = z
  .object({
    jobTitle: z.string().max(120).optional(),
    yearsExperience: z.number().int().min(0).max(70).optional(),
    bio: z.string().max(2000).optional(),
    industrySector: z.string().max(120).optional(),
    specialisations: z.array(z.string().max(80)).max(12).optional(),
    collaborationInterests: z.array(z.string().max(80)).max(12).optional(),
    availability: z.enum(["open", "limited", "closed"]).optional(),
    weeklyHoursCapacity: z.number().int().min(0).max(60).optional(),
    engagementTypes: z
      .array(z.enum(["mentoring", "pilot", "consulting", "funding", "data_access", "infrastructure"]))
      .optional(),
    languages: z.array(z.string().max(50)).max(10).optional(),
    discoverable: z.boolean().optional(),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const { id } = await routeParams!.params;
  const profile = await profilesRepository.getExpertById(id);
  if (!profile) return apiError("NOT_FOUND", "Expert profile not found", 404, ctx.requestId);

  const [fieldProvenance, expertiseClaims] = await Promise.all([
    prisma.fieldProvenance.findMany({ where: { entityType: "expert", entityId: id } }),
    prisma.expertiseClaim.findMany({
      where: { profileId: id, profileType: "expert" },
      include: { evidenceLinks: true },
    }),
  ]);

  const workHistoryCount = Array.isArray((profile as { workHistory?: unknown }).workHistory)
    ? ((profile as { workHistory?: unknown[] }).workHistory?.length ?? 0)
    : 0;

  const completeness = evaluateProfileCompleteness({
    profileType: "expert",
    bio: profile.bio,
    institutionId: profile.institutionId,
    titleOrJobTitle: profile.jobTitle,
    skillsCount: profile.skills.length,
    projectsOrWorkHistoryCount: profile.projects.length + workHistoryCount,
    availabilityConfirmedAt: (profile as { availabilityConfirmedAt?: Date | null }).availabilityConfirmedAt,
    affiliationConfirmedAt: (profile as { affiliationConfirmedAt?: Date | null }).affiliationConfirmedAt,
  });

  const keywords = extractProfileMatchKeywords([
    profile.industrySector,
    profile.jobTitle,
    ...((profile as { specialisations?: string[] }).specialisations ?? []),
    ...profile.skills.map((s) => s.name),
  ]);

  const relevantChallenges =
    keywords.length > 0
      ? await prisma.problem.findMany({
          where: {
            visibility: "public",
            status: { not: "draft" },
            OR: keywords.flatMap((kw) => [
              { title: { contains: kw, mode: "insensitive" as const } },
              { description: { contains: kw, mode: "insensitive" as const } },
              { subdomain: { contains: kw, mode: "insensitive" as const } },
            ]),
          },
          select: {
            id: true,
            title: true,
            urgency: true,
            status: true,
            geography: true,
            subdomain: true,
            domain: { select: { slug: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 4,
        })
      : [];

  return apiSuccess(
    {
      ...profile,
      completeness,
      fieldProvenance,
      expertiseClaims,
      relevantChallenges,
    },
    ctx.requestId
  );
});

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const { id } = await routeParams!.params;
    const existing = await prisma.expertProfile.findUnique({ where: { id } });
    if (!existing) return apiError("NOT_FOUND", "Expert profile not found", 404, ctx.requestId);

    requireOwnership(ctx.session, existing.userId);

    const body = await request.json();
    const parsed = UpdateExpertSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid profile update", 400, ctx.requestId, parsed.error.flatten());
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const prof = await tx.expertProfile.update({
        where: { id },
        data: {
          ...parsed.data,
          ...(parsed.data.availability !== undefined || parsed.data.weeklyHoursCapacity !== undefined
            ? { availabilityConfirmedAt: now }
            : {}),
          ...(parsed.data.discoverable === false ? { indexStatus: "excluded" } : { indexStatus: "pending" }),
        },
      });
      if (parsed.data.availability !== undefined || parsed.data.weeklyHoursCapacity !== undefined) {
        await tx.fieldProvenance.upsert({
          where: { entityType_entityId_fieldName: { entityType: "expert", entityId: id, fieldName: "availability" } },
          create: {
            entityType: "expert",
            entityId: id,
            fieldName: "availability",
            sourceProvider: "user_submitted",
            verificationStatus: "user_confirmed",
            verificationMethod: "owner_profile_update",
            confirmedAt: now,
          },
          update: {
            sourceProvider: "user_submitted",
            verificationStatus: "user_confirmed",
            verificationMethod: "owner_profile_update",
            confirmedAt: now,
          },
        });
      }
      await tx.indexJob.create({
        data: {
          entityType: "profile",
          entityId: id,
          operation: parsed.data.discoverable === false ? "delete" : "upsert",
        },
      });
      if (parsed.data.discoverable === false) {
        await tx.match.updateMany({
          where: { profileId: id, profileType: "expert" },
          data: { status: "expired", evidence: Prisma.DbNull, rationale: Prisma.DbNull },
        });
      }
      return prof;
    });
    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
