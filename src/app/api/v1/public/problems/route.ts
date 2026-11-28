import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authenticatePublicApiKey } from "@/lib/api/public-keys";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await authenticatePublicApiKey(request.headers.get("authorization"), "problems:read");
  if (!auth.ok) {
    const headers: Record<string, string> = {};
    if (auth.retryAfter) headers["Retry-After"] = String(auth.retryAfter);
    return NextResponse.json({ error: { code: auth.code, message: auth.message } }, { status: auth.status, headers });
  }

  if (auth.isSandbox) {
    return NextResponse.json(
      {
        data: [
          {
            id: "sandbox-prob-1",
            title: "Sandbox Clean Water Fluoride Monitoring",
            domain: "clean-water-sanitation",
            urgency: "high",
            status: "submitted",
            geography: "Patiala, Punjab",
          },
        ],
        meta: { sandbox: true },
      },
      { headers: { "X-RateLimit-Limit": String(auth.limit), "X-RateLimit-Remaining": String(auth.remaining) } }
    );
  }

  const domain = request.nextUrl.searchParams.get("domain") || undefined;
  const status = request.nextUrl.searchParams.get("status") || undefined;

  const rows = await prisma.problem.findMany({
    where: {
      visibility: "public",
      ...(domain ? { domain: { slug: domain } } : {}),
      ...(status ? { status: status as never } : {}),
    },
    take: 25,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      description: true,
      geography: true,
      geoPrecision: true,
      urgency: true,
      status: true,
      createdAt: true,
      domain: { select: { slug: true, name: true } },
    },
  });

  return NextResponse.json(
    { data: rows, meta: { count: rows.length } },
    { headers: { "X-RateLimit-Limit": String(auth.limit), "X-RateLimit-Remaining": String(auth.remaining) } }
  );
}
