import { NextRequest } from "next/server";
import { withApiHandler, apiSuccess, apiError } from "@/lib/api/handler";
import { callAssistantAi } from "@/lib/ai/assistant-proxy";

export const runtime = "nodejs";

export const POST = withApiHandler(async (request: NextRequest, ctx) => {
  const body = await request.json();
  if (!body?.text || typeof body.text !== "string") {
    return apiError("VALIDATION_ERROR", "text is required", 400, ctx.requestId);
  }
  try {
    const resp = await callAssistantAi("/lang/transliterate", {
      method: "POST",
      body: {
        text: body.text,
        from_script: body.from_script ?? "Latn",
        to_script: body.to_script ?? "Guru",
      },
    });
    if (resp.ok) return apiSuccess(await resp.json(), ctx.requestId);
  } catch {
    // Fallback
  }
  return apiSuccess({ text: body.text, suggested: false }, ctx.requestId);
});
