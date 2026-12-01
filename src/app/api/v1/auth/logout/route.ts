import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { hashToken } from "@/lib/auth/tokens";
import { getRefreshToken, clearAuthCookies, getSessionFromRequest } from "@/lib/auth/session";
import { successResponse, Errors } from "@/lib/api/response";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);
    const rawRefreshToken = getRefreshToken(request);

    // Logout all devices
    const logoutAll = new URL(request.url).searchParams.get("all") === "true";

    let targetUserId = session?.sub;

    if (rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      if (!targetUserId) {
        const storedToken = await prisma.refreshToken.findUnique({
          where: { tokenHash },
          select: { userId: true },
        });
        targetUserId = storedToken?.userId;
      }

      if (logoutAll && targetUserId) {
        // Revoke all refresh tokens for this user
        await prisma.refreshToken.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      } else {
        // Revoke only the current refresh token
        await prisma.refreshToken.updateMany({
          where: { tokenHash, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      if (targetUserId) {
        await prisma.auditLog.create({
          data: {
            actorId: targetUserId,
            action: logoutAll ? "auth.logout.all_devices" : "auth.logout",
            entityType: "User",
            entityId: targetUserId,
            ip: request.headers.get("x-forwarded-for") ?? undefined,
            userAgent: request.headers.get("user-agent") ?? undefined,
          },
        });
      }
    }

    const response = successResponse({ loggedOut: true });
    clearAuthCookies(response as NextResponse);
    return response;
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}
