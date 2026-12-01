import { NextRequest } from "next/server";
import { getSession, getSessionFromRequest } from "@/lib/auth/session";
import prisma from "@/lib/db";
import { successResponse, Errors } from "@/lib/api/response";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    let session = await getSessionFromRequest(request);
    if (!session) {
      session = await getSession().catch(() => null);
    }
    if (!session) return Errors.UNAUTHORIZED();

    const user = await prisma.user.findUnique({
      where: { id: session.sub, deletedAt: null },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        emailVerifiedAt: true,
        avatarUrl: true,
        locale: true,
        createdAt: true,
        researcherProfile: {
          select: { id: true, title: true, department: true, availability: true },
        },
        expertProfile: {
          select: { id: true, jobTitle: true, industrySector: true, availability: true },
        },
      },
    });

    if (!user) return Errors.UNAUTHORIZED();

    return successResponse({
      ...user,
      emailVerified: !!user.emailVerifiedAt,
    });
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}
