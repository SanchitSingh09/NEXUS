import crypto from "node:crypto";
import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, requireVerified } from "@/lib/api/handler";
import { getStorageProvider } from "@/lib/submissions/storage";
import { recordAuditEvent } from "@/lib/privacy/audit";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const session = requireVerified(ctx.session);
  const exportsList = await prisma.dataExportRequest.findMany({
    where: { userId: session.sub },
    orderBy: { createdAt: "desc" },
    take: 15,
  });
  return apiSuccess(exportsList, ctx.requestId);
});

export const POST = withApiHandler(
  async (_request: NextRequest, ctx) => {
    const session = requireVerified(ctx.session);

    const [user, problems, consents, guidedSessions] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.sub },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          locale: true,
          organisationId: true,
          createdAt: true,
        },
      }),
      prisma.problem.findMany({
        where: { submitterId: session.sub },
        include: {
          submissionAssets: {
            select: {
              id: true,
              originalFilename: true,
              mimeType: true,
              sizeBytes: true,
              inputCategory: true,
              processingStatus: true,
              uploadedAt: true,
            },
          },
          draftRevisions: {
            select: {
              id: true,
              versionNumber: true,
              operationType: true,
              title: true,
              description: true,
              createdAt: true,
            },
          },
        },
      }),
      prisma.consentRecord.findMany({ where: { userId: session.sub } }),
      prisma.guidedSession.findMany({
        where: { userId: session.sub },
        select: {
          id: true,
          problemId: true,
          originalDescription: true,
          answers: true,
          improvedDescription: true,
          userEditedDescription: true,
          confirmationStatus: true,
          createdAt: true,
        },
      }),
    ]);

    const exportPayload = {
      exportedAt: new Date().toISOString(),
      notice: "Includes user-owned submissions, drafts, revisions, attachment metadata, guided sessions, and consent records. Other users' private records are excluded.",
      user,
      problems,
      consents,
      guidedSessions,
    };

    const exportId = crypto.randomUUID();
    const storageKey = `exports/${session.sub}/${exportId}.json`;
    const buf = Buffer.from(JSON.stringify(exportPayload, null, 2), "utf-8");
    await getStorageProvider().putObject(storageKey, buf);

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const created = await prisma.dataExportRequest.create({
      data: {
        id: exportId,
        userId: session.sub,
        status: "completed",
        format: "json",
        storageKey,
        expiresAt,
      },
    });

    await recordAuditEvent({
      actorId: session.sub,
      action: "data_export_created",
      entityType: "data_export",
      entityId: created.id,
      meta: { sizeBytes: buf.length },
    });

    return apiSuccess(created, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
