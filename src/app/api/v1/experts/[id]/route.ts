import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/db";
import { profilesRepository } from "@/lib/repositories/profiles.repository";
import { withApiHandler, apiSuccess, apiError, requireOwnership } from "@/lib/api/handler";

export const runtime = "nodejs";

const UpdateExpertSchema = z
  .object({
    jobTitle: z.string().max(120).optional(),
    yearsExperience: z.number().int().min(0).max(70).optional(),
    bio: z.string().max(2000).optional(),
    industrySector: z.string().max(120).optional(),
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
  return apiSuccess(profile, ctx.requestId);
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

    const updated = await prisma.$transaction(async (tx) => {
      const prof = await tx.expertProfile.update({
        where: { id },
        data: {
          ...parsed.data,
          ...(parsed.data.discoverable === false ? { indexStatus: "excluded" } : { indexStatus: "pending" }),
        },
      });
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
