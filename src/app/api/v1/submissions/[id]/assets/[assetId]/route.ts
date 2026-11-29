import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { getStorageProvider } from "@/lib/submissions/storage";
import { evaluateProblemAccess } from "@/lib/privacy/policy";
import { recordAuditEvent } from "@/lib/privacy/audit";

export const runtime = "nodejs";

export const GET = withApiHandler(async (request: NextRequest, ctx, routeParams) => {
  const session = requireVerified(ctx.session);
  const { id, assetId } = await routeParams!.params;

  const asset = await prisma.submissionAsset.findFirst({
    where: { id: assetId, problemId: id },
    include: {
      problem: {
        select: { id: true, submitterId: true, visibility: true, status: true, organisationId: true, deletedAt: true },
      },
    },
  });
  if (!asset) return apiError("NOT_FOUND", "Attachment not found", 404, ctx.requestId);

  const [actorUser, collab] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.sub }, select: { id: true, role: true, organisationId: true } }),
    prisma.challengeCollaborator.findFirst({
      where: { problemId: id, userId: session.sub },
      select: { status: true, permissionLevel: true },
    }),
  ]);
  const decision = evaluateProblemAccess(
    actorUser || { id: session.sub, role: session.role },
    asset.problem,
    collab,
    "download_attachment"
  );
  if (!decision.allowed) {
    return apiError("FORBIDDEN", "You do not have access to this attachment", 403, ctx.requestId);
  }

  const url = new URL(request.url);
  const download = url.searchParams.get("download") === "1";
  const inline = url.searchParams.get("inline") === "1";
  if (
    download ||
    (inline &&
      (asset.mimeType.startsWith("image/") ||
        asset.mimeType === "application/pdf" ||
        asset.mimeType.startsWith("audio/")))
  ) {
    try {
      const buf = await getStorageProvider().getObject(asset.storageKey);
      await recordAuditEvent({
        actorId: session.sub,
        action: "attachment_downloaded",
        entityType: "submission_asset",
        entityId: asset.id,
        meta: { problemId: id, inline },
      });
      const disp = download
        ? `attachment; filename="${asset.originalFilename.replace(/"/g, "")}"`
        : `inline; filename="${asset.originalFilename.replace(/"/g, "")}"`;
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type": asset.mimeType,
          "Content-Disposition": disp,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    } catch {
      return apiError("STORAGE_ERROR", "Attachment file could not be read from storage.", 500, ctx.requestId);
    }
  }

  return apiSuccess(
    {
      id: asset.id,
      problemId: asset.problemId,
      originalFilename: asset.originalFilename,
      mimeType: asset.mimeType,
      extension: asset.extension,
      sizeBytes: asset.sizeBytes,
      sha256: asset.sha256,
      inputCategory: asset.inputCategory,
      uploadStatus: asset.uploadStatus,
      processingStatus: asset.processingStatus,
      processingError: asset.processingError,
      pageCount: asset.pageCount,
      mediaMetadata: asset.mediaMetadata,
      uploadedAt: asset.uploadedAt,
      processedAt: asset.processedAt,
    },
    ctx.requestId
  );
});

export const DELETE = withApiHandler(
  async (_request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id, assetId } = await routeParams!.params;

    const asset = await prisma.submissionAsset.findFirst({
      where: { id: assetId, problemId: id },
      include: { problem: { select: { submitterId: true } } },
    });
    if (!asset) return apiError("NOT_FOUND", "Attachment not found", 404, ctx.requestId);
    if (session.role !== "admin" && asset.problem.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not have permission to remove this attachment", 403, ctx.requestId);
    }

    await getStorageProvider().deleteObject(asset.storageKey);
    await prisma.submissionAsset.delete({ where: { id: assetId } });

    return apiSuccess({ deleted: true, id: assetId }, ctx.requestId);
  },
  { requireCsrf: true }
);
