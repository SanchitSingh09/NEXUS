import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireVerified } from "@/lib/api/handler";
import { recordAuditEvent } from "@/lib/privacy/audit";

export const runtime = "nodejs";

const ConsentSchema = z
  .object({
    purpose: z.enum([
      "gemini_challenge_analysis",
      "gemini_vision_ocr",
      "gemini_document_intelligence",
      "gemini_audio_stt",
      "gemini_multilingual",
    ]),
    status: z.enum(["granted", "withdrawn"]),
    dataCategories: z.array(z.string().max(80)).max(10).optional(),
    problemId: z.string().uuid().optional(),
  })
  .strict();

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const session = requireVerified(ctx.session);
  const rows = await prisma.consentRecord.findMany({
    where: { userId: session.sub },
    orderBy: { updatedAt: "desc" },
  });
  return apiSuccess(rows, ctx.requestId);
});

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireVerified(ctx.session);
    const body = await request.json().catch(() => ({}));
    const parsed = ConsentSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid consent payload", 400, ctx.requestId, parsed.error.flatten());
    }

    const d = parsed.data;
    const now = new Date();
    const record = await prisma.consentRecord.upsert({
      where: { userId_purpose: { userId: session.sub, purpose: d.purpose } },
      update: {
        status: d.status,
        dataCategories: d.dataCategories || [],
        noticeVersion: "2026-11-29.v1",
        ...(d.status === "granted" ? { grantedAt: now, withdrawnAt: null } : { withdrawnAt: now }),
      },
      create: {
        userId: session.sub,
        problemId: d.problemId ?? null,
        purpose: d.purpose,
        provider: "google_gemini",
        dataCategories: d.dataCategories || [],
        noticeVersion: "2026-11-29.v1",
        status: d.status,
        grantedAt: now,
        withdrawnAt: d.status === "withdrawn" ? now : null,
      },
    });

    await recordAuditEvent({
      actorId: session.sub,
      action: d.status === "granted" ? "consent_granted" : "consent_withdrawn",
      entityType: "consent_record",
      entityId: record.id,
      meta: { purpose: d.purpose, noticeVersion: record.noticeVersion },
    });

    return apiSuccess(record, ctx.requestId);
  },
  { requireCsrf: true }
);
