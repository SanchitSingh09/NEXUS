import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/db";
import { profilesRepository } from "@/lib/repositories/profiles.repository";
import { withApiHandler, apiSuccess, apiError, requireOwnership } from "@/lib/api/handler";
import { evaluateProfileCompleteness, extractProfileMatchKeywords } from "@/lib/research/profile-foundation";

export const runtime = "nodejs";

const UpdateResearcherSchema = z
  .object({
    title: z.string().max(120).optional(),
    department: z.string().max(150).optional(),
    bio: z.string().max(2000).optional(),
    researchAreas: z.array(z.string().max(80)).max(12).optional(),
    secondaryResearchAreas: z.array(z.string().max(80)).max(12).optional(),
    researchMethods: z.array(z.string().max(80)).max(12).optional(),
    researchInterests: z.array(z.string().max(80)).max(12).optional(),
    availability: z.enum(["open", "limited", "closed"]).optional(),
    weeklyHoursCapacity: z.number().int().min(0).max(60).optional(),
    languages: z.array(z.string().max(50)).max(10).optional(),
    orcid: z.string().max(40).nullable().optional(),
    discoverable: z.boolean().optional(),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const { id } = await routeParams!.params;
  const profile = await profilesRepository.getResearcherById(id);
  if (!profile) return apiError("NOT_FOUND", "Researcher profile not found", 404, ctx.requestId);

  const [fieldProvenance, expertiseClaims] = await Promise.all([
    prisma.fieldProvenance.findMany({ where: { entityType: "researcher", entityId: id } }),
    prisma.expertiseClaim.findMany({
      where: { profileId: id, profileType: "researcher" },
      include: { evidenceLinks: true },
    }),
  ]);

  const completeness = evaluateProfileCompleteness({
    profileType: "researcher",
    bio: profile.bio,
    institutionId: profile.institutionId,
    titleOrJobTitle: profile.title,
    orcid: profile.orcid,
    researchAreasCount: profile.researchAreas.length,
    skillsCount: profile.skills.length,
    publicationsCount: profile.publications.length,
    projectsOrWorkHistoryCount: profile.projects.length,
    availabilityConfirmedAt: (profile as { availabilityConfirmedAt?: Date | null }).availabilityConfirmedAt,
    affiliationConfirmedAt: (profile as { affiliationConfirmedAt?: Date | null }).affiliationConfirmedAt,
    lastExternalSyncAt: (profile as { lastExternalSyncAt?: Date | null }).lastExternalSyncAt,
  });

  const keywords = extractProfileMatchKeywords([
    ...profile.researchAreas,
    ...((profile as { researchInterests?: string[] }).researchInterests ?? []),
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
    const existing = await prisma.researcherProfile.findUnique({ where: { id } });
    if (!existing) return apiError("NOT_FOUND", "Researcher profile not found", 404, ctx.requestId);

    requireOwnership(ctx.session, existing.userId);

    const body = await request.json();
    const parsed = UpdateResearcherSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid profile update", 400, ctx.requestId, parsed.error.flatten());
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const prof = await tx.researcherProfile.update({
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
          where: { entityType_entityId_fieldName: { entityType: "researcher", entityId: id, fieldName: "availability" } },
          create: {
            entityType: "researcher",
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
          where: { profileId: id, profileType: "researcher" },
          data: { status: "expired", evidence: Prisma.DbNull, rationale: Prisma.DbNull },
        });
      }
      return prof;
    });
    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
