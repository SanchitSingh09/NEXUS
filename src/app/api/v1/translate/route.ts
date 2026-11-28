import { NextRequest } from "next/server";
import { z } from "zod";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

const TranslateBodySchema = z.object({
  items: z.array(z.string().max(4000)).min(1).max(20),
  source_lang: z.string().optional(),
  target_lang: z.string().default("en"),
  purpose: z.enum(["display", "search", "moderation", "draft"]).default("display"),
  check_back_translation: z.boolean().default(false),
});

export const POST = withApiHandler(async (request: NextRequest, ctx) => {
  const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
  const body = await request.json();
  const parsed = TranslateBodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError("VALIDATION_ERROR", "Invalid translation request", 400, ctx.requestId, parsed.error.flatten());
  }

  try {
    const resp = await callAssistantAi("/translate", {
      method: "POST",
      body: {
        ...parsed.data,
        auth_scope: `user:${session.sub}`,
      },
    });
    if (resp.ok) return apiSuccess(await resp.json(), ctx.requestId);
  } catch {
    // Graceful fallback: return original text with notice
  }

  return apiSuccess(
    {
      items: parsed.data.items.map((text) => ({
        text,
        source_lang: parsed.data.source_lang ?? "en",
        target_lang: parsed.data.target_lang,
        is_translation: false,
        low_confidence: true,
        fallback: true,
      })),
    },
    ctx.requestId
  );
});
