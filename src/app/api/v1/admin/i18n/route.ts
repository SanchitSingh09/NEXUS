import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import en from "@/lib/i18n/catalogues/en.json";
import hi from "@/lib/i18n/catalogues/hi.json";
import pa from "@/lib/i18n/catalogues/pa.json";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  requireRole(ctx.session, ["admin"]);
  const totalKeys = Object.keys(en).length;
  const coverage = {
    en: { total: totalKeys, translated: Object.keys(en).length, tier: "supported", nativeReviewed: true },
    hi: { total: totalKeys, translated: Object.keys(hi).length, tier: "experimental", nativeReviewed: false },
    pa: { total: totalKeys, translated: Object.keys(pa).length, tier: "experimental", nativeReviewed: false },
  };

  const [glossary, pendingTranslations, languages] = await Promise.all([
    prisma.glossaryTerm.findMany({ take: 50 }),
    prisma.translation.findMany({ where: { status: "fresh" }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.language.findMany({ orderBy: { code: "asc" } }),
  ]);

  return apiSuccess({ coverage, glossary, pendingTranslations, languages }, ctx.requestId);
});

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["admin"]);
    const body = await request.json();

    if (body.action === "review_translation" && body.translationId) {
      const updated = await prisma.translation.update({
        where: { id: String(body.translationId) },
        data: {
          status: body.approve ? "reviewed" : "rejected",
          method: body.correctedText ? "human" : undefined,
          text: body.correctedText || undefined,
          reviewedBy: session.sub,
        },
      });
      return apiSuccess(updated, ctx.requestId);
    }

    return apiError("VALIDATION_ERROR", "Unsupported i18n admin action", 400, ctx.requestId);
  },
  { requireCsrf: true }
);
