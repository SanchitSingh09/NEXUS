import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { getStorageProvider } from "@/lib/submissions/storage";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

const DOC_RATE_MAX = 15;
const DOC_WINDOW_MS = 10 * 60 * 1000;
const docBuckets = new Map<string, { count: number; resetAt: number }>();

function checkDocRateLimit(userId: string): boolean {
  const now = Date.now();
  let b = docBuckets.get(userId);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + DOC_WINDOW_MS };
    docBuckets.set(userId, b);
  }
  b.count += 1;
  return b.count <= DOC_RATE_MAX;
}

export const POST = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const session = requireVerified(ctx.session);
    const { id } = await routeParams!.params;

    if (!checkDocRateLimit(session.sub)) {
      return apiError(
        "RATE_LIMITED",
        "Document processing rate limit reached. Please wait a few minutes before retrying.",
        429,
        ctx.requestId
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      forceReprocess?: boolean;
      allowUnrelatedCombine?: boolean;
      assetIds?: string[];
    };

    const submission = await prisma.problem.findUnique({
      where: { id },
      include: {
        submissionAssets: {
          where: { inputCategory: "document" },
          orderBy: { uploadedAt: "asc" },
        },
      },
    });
    if (!submission) return apiError("NOT_FOUND", "Submission not found", 404, ctx.requestId);
    if (session.role !== "admin" && submission.submitterId !== session.sub) {
      return apiError("FORBIDDEN", "You do not own this submission", 403, ctx.requestId);
    }

    let targetAssets = [...submission.submissionAssets];
    if (Array.isArray(body.assetIds) && body.assetIds.length > 0) {
      const wanted = new Set(body.assetIds);
      targetAssets = targetAssets.filter((a) => wanted.has(a.id));
    }

    if (targetAssets.length === 0) {
      return apiError("VALIDATION_ERROR", "Upload at least one document before processing.", 400, ctx.requestId);
    }

    const sortedAssets = targetAssets.sort((a, b) => {
      const am = a.mediaMetadata as Record<string, unknown> | null;
      const bm = b.mediaMetadata as Record<string, unknown> | null;
      const ao = Number(am?.pageOrder ?? am?.docOrder ?? a.pageCount ?? 999);
      const bo = Number(bm?.pageOrder ?? bm?.docOrder ?? b.pageCount ?? 999);
      return ao - bo;
    });

    const storage = getStorageProvider();
    const docsPayload: Array<{
      asset_id: string;
      filename: string;
      mime_type: string;
      file_base64: string;
      sha256: string;
    }> = [];

    for (const asset of sortedAssets) {
      try {
        const buf = await storage.getObject(asset.storageKey);
        docsPayload.push({
          asset_id: asset.id,
          filename: asset.originalFilename,
          mime_type: asset.mimeType,
          file_base64: buf.toString("base64"),
          sha256: asset.sha256,
        });
      } catch {
        return apiError(
          "STORAGE_ERROR",
          `Could not read document "${asset.originalFilename}" from storage.`,
          500,
          ctx.requestId
        );
      }
    }

    await prisma.problem.update({
      where: { id },
      data: { processingStatus: "processing" },
    });

    try {
      const resp = await fetch(`${AI_URL}/ai/v1/submissions/process-documents`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": AI_SECRET,
          "X-Request-ID": ctx.requestId,
        },
        body: JSON.stringify({
          submission_id: id,
          documents: docsPayload,
          force_reprocess: Boolean(body.forceReprocess),
          allow_unrelated_combine: Boolean(body.allowUnrelatedCombine),
        }),
        signal: AbortSignal.timeout(120_000),
      });

      const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
      if (!resp.ok || !json) {
        const errObj = json?.error as { code?: string; message?: string } | undefined;
        await prisma.problem.update({
          where: { id },
          data: { processingStatus: "failed" },
        });
        return apiError(
          errObj?.code || "AI_UNAVAILABLE",
          errObj?.message || "Document processing service is temporarily unavailable. Your uploaded documents are preserved.",
          resp.status || 502,
          ctx.requestId
        );
      }

      const docs = (json.documents as Array<Record<string, unknown>>) || [];
      const extraction = (json.extraction as Record<string, unknown> | null) || null;
      const academicClassification = (json.academic_classification as Record<string, unknown> | null) || null;
      const consolidatedText =
        (typeof extraction?.consolidated_challenge_description === "string" &&
          extraction.consolidated_challenge_description.trim()) ||
        docs
          .flatMap((d) => ((d.sections as Array<Record<string, unknown>>) || []).map((s) => String(s.text || "")))
          .filter(Boolean)
          .join("\n\n")
          .slice(0, 20000);

      const hasAnySuccess = docs.some((d) => d.status === "success" || d.status === "partial");
      const nextProblemStatus = hasAnySuccess ? "awaiting_user_review" : "failed";

      await prisma.problem.update({
        where: { id },
        data: {
          extractedText: consolidatedText || null,
          processingStatus: nextProblemStatus,
        },
      });

      await Promise.all(
        sortedAssets.map(async (asset) => {
          const docOut = docs.find((d) => d.asset_id === asset.id);
          const docStatus = String(docOut?.status || "failed");
          const mappedStatus =
            docStatus === "success" || docStatus === "partial" ? "awaiting_user_review" : "failed";
          const existingMeta = (asset.mediaMetadata as Record<string, unknown> | null) || {};
          await prisma.submissionAsset.update({
            where: { id: asset.id },
            data: {
              pageCount: Number(docOut?.page_or_slide_count ?? asset.pageCount ?? 1),
              processingStatus: mappedStatus,
              processedAt: new Date(),
              processingError: typeof docOut?.error_message === "string" ? docOut.error_message : null,
              mediaMetadata: {
                ...existingMeta,
                fileType: docOut?.file_type ?? null,
                tablesCount: docOut?.tables_count ?? 0,
                scannedPages: docOut?.scanned_pages ?? [],
                warnings: docOut?.warnings ?? [],
                extractionVersion: json.extraction_version ?? "3.0.0",
                academicClassification: academicClassification ?? existingMeta.academicClassification ?? null,
              } as object,
            },
          });
        })
      );

      return apiSuccess(json, ctx.requestId);
    } catch (err) {
      await prisma.problem.update({
        where: { id },
        data: { processingStatus: "failed" },
      });
      return apiError(
        "AI_SERVICE_ERROR",
        err instanceof Error
          ? `Document processing interrupted (${err.message}). Your uploaded documents have been preserved.`
          : "Document processing interrupted. Your uploaded documents have been preserved.",
        502,
        ctx.requestId
      );
    }
  },
  { requireCsrf: true }
);
