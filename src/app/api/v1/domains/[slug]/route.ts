import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { successResponse, Errors } from "@/lib/api/response";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;

    const domain = await prisma.domain.findUnique({
      where: { slug },
      include: {
        _count: { select: { problems: true } },
      },
    });

    if (!domain) return Errors.NOT_FOUND("Domain");

    return successResponse(domain);
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}
