import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth/session";

export const runtime = "nodejs";

const AI_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
const AI_SECRET = process.env.SERVICE_SHARED_SECRET || "nexus-dev-ai-shared-secret-change-me";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; runId: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id, runId } = await context.params;
  const problem = await prisma.problem.findUnique({ where: { id }, select: { submitterId: true } });
  if (!problem) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (session.role !== "admin" && problem.submitterId !== session.sub) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const upstream = await fetch(`${AI_URL}/ai/v1/match/run/${runId}/stream`, {
    headers: { "X-Service-Secret": AI_SECRET },
  });
  if (!upstream.ok || !upstream.body) {
    return NextResponse.json({ error: "Stream unavailable" }, { status: 503 });
  }

  return new NextResponse(upstream.body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
