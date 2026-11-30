import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { CURATED_IMAGE_BY_ID } from "@/lib/challenges/image-library";
import {
  selectChallengeCoverImage,
  type CoverImageOverrideMetadata,
} from "@/lib/challenges/cover-image-selector";

export const runtime = "nodejs";

const UpdateCoverSchema = z.object({
  mode: z.enum(["curated", "auto", "remove"]),
  assetId: z.string().min(1).max(120).optional(),
  alt: z.string().max(240).optional(),
});

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    const existing = await prisma.problem.findUnique({
      where: { id },
      include: {
        domain: { select: { slug: true, name: true } },
      },
    });
    if (!existing) return apiError("NOT_FOUND", "Challenge not found", 404, ctx.requestId);
    if (session.role !== "admin" && existing.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "Only the challenge owner or an admin can update the cover image.", 403, ctx.requestId);
    }

    const body = await request.json().catch(() => null);
    const parsed = UpdateCoverSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid cover image update payload", 400, ctx.requestId, parsed.error.flatten());
    }

    const prevStructured = ((existing.structured as Record<string, unknown> | null) ?? {});
    let nextCoverMeta: CoverImageOverrideMetadata | null = null;

    if (parsed.data.mode === "curated") {
      if (!parsed.data.assetId || !CURATED_IMAGE_BY_ID.has(parsed.data.assetId)) {
        return apiError("VALIDATION_ERROR", "Selected curated image assetId does not exist.", 400, ctx.requestId);
      }
      const asset = CURATED_IMAGE_BY_ID.get(parsed.data.assetId)!;
      nextCoverMeta = {
        assetId: asset.assetId,
        url: asset.path,
        alt: parsed.data.alt?.trim() || undefined,
        explicitlyApproved: true,
        status: "active",
        updatedBy: session.sub,
        updatedAt: new Date().toISOString(),
      };
    } else if (parsed.data.mode === "remove") {
      nextCoverMeta = {
        status: "removed",
        explicitlyApproved: false,
        updatedBy: session.sub,
        updatedAt: new Date().toISOString(),
      };
    }

    const nextStructured: Record<string, unknown> = { ...prevStructured };
    if (nextCoverMeta) {
      nextStructured.coverImage = nextCoverMeta;
    } else {
      delete nextStructured.coverImage;
    }

    await prisma.problem.update({
      where: { id },
      data: {
        structured: nextStructured as Prisma.InputJsonValue,
      },
    });

    const coverImage = selectChallengeCoverImage({
      id: existing.id,
      title: existing.title,
      description: existing.description,
      visibility: existing.visibility,
      domainSlug: existing.domain?.slug ?? null,
      domainName: existing.domain?.name ?? null,
      subdomain: existing.subdomain ?? null,
      geography: existing.geography ?? null,
      stakeholders: existing.stakeholders ?? [],
      structured: nextStructured,
      publicAssets: null,
    });

    return apiSuccess({ problemId: id, coverImage }, ctx.requestId);
  },
  { requireCsrf: true }
);
