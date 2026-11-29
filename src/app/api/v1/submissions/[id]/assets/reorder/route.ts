import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

const ReorderSchema = z
  .object({
    orderedAssetIds: z.array(z.string().uuid()).min(1).max(20),
    rotations: z.record(z.string(), z.number().int()).optional(),
  })
  .strict();

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    const submission = await prisma.problem.findUnique({
      where: { id },
      select: { id: true, submitterId: true },
    });
    if (!submission) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
    if (session.role !== "admin" && submission.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this submission", 403, ctx.requestId);
    }

    const body = await request.json().catch(() => ({}));
    const parsed = ReorderSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid reorder payload", 400, ctx.requestId, parsed.error.flatten());
    }

    const { orderedAssetIds, rotations } = parsed.data;
    const assets = await prisma.submissionAsset.findMany({
      where: { problemId: id, id: { in: orderedAssetIds } },
      select: { id: true, mediaMetadata: true },
    });
    const byId = new Map(assets.map((a) => [a.id, a]));

    await Promise.all(
      orderedAssetIds.map((assetId, idx) => {
        const existing = byId.get(assetId);
        if (!existing) return Promise.resolve();
        const prevMeta = (existing.mediaMetadata as Record<string, unknown> | null) ?? {};
        const rot = rotations?.[assetId];
        return prisma.submissionAsset.update({
          where: { id: assetId },
          data: {
            pageCount: idx + 1,
            mediaMetadata: {
              ...prevMeta,
              pageOrder: idx + 1,
              ...(typeof rot === "number" ? { rotationDeg: ((rot % 360) + 360) % 360 } : {}),
            },
          },
        });
      })
    );

    return apiSuccess({ reordered: true, orderedAssetIds }, ctx.requestId);
  },
  { requireCsrf: true }
);
