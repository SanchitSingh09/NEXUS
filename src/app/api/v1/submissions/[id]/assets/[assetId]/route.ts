import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { getStorageProvider } from "@/lib/submissions/storage";

export const runtime = "nodejs";

export const GET = withApiHandler(async (request: NextRequest, ctx, routeParams) => {
  const session = requireVerified(ctx.session);
  const { id, assetId } = await routeParams!.params;

  const asset = await prisma.submissionAsset.findFirst({
    where: { id: assetId, problemId: id },
    include: { problem: { select: { submitterId: true } } },
  });
  if (!asset) return apiError("NOT_FOUND", "Attachment not found", 404, ctx.requestId);
  if (session.role !== "admin" && asset.problem.submitterId !== session.sub) {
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
