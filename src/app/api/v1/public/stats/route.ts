import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authenticatePublicApiKey } from "@/lib/api/public-keys";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await authenticatePublicApiKey(request.headers.get("authorization"), "stats:read");
  if (!auth.ok) {
    return NextResponse.json({ error: { code: auth.code, message: auth.message } }, { status: auth.status });
  }

  const [problems, researchers, experts, institutions] = await Promise.all([
    prisma.problem.count({ where: { visibility: "public" } }),
    prisma.researcherProfile.count({ where: { discoverable: true } }),
    prisma.expertProfile.count({ where: { discoverable: true } }),
    prisma.institution.count(),
  ]);

  return NextResponse.json(
    { data: { problems, researchers, experts, institutions } },
    { headers: { "X-RateLimit-Limit": String(auth.limit), "X-RateLimit-Remaining": String(auth.remaining) } }
  );
}
