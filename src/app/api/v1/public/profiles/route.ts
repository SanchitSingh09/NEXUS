import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authenticatePublicApiKey } from "@/lib/api/public-keys";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await authenticatePublicApiKey(request.headers.get("authorization"), "profiles:read");
  if (!auth.ok) {
    return NextResponse.json({ error: { code: auth.code, message: auth.message } }, { status: auth.status });
  }
  if (auth.isSandbox) {
    return NextResponse.json({
      data: [{ id: "sandbox-res-1", type: "researcher", name: "Dr. Sandbox Researcher", availability: "open" }],
      meta: { sandbox: true },
    });
  }

  const researchers = await prisma.researcherProfile.findMany({
    where: { discoverable: true },
    take: 20,
    select: {
      id: true,
      title: true,
      department: true,
      availability: true,
      researchAreas: true,
      languages: true,
      user: { select: { fullName: true } },
      institution: { select: { name: true, city: true, country: true } },
    },
  });

  return NextResponse.json(
    { data: researchers },
    { headers: { "X-RateLimit-Limit": String(auth.limit), "X-RateLimit-Remaining": String(auth.remaining) } }
  );
}
