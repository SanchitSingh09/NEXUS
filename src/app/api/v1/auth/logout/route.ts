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

    if (session && rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      
      if (logoutAll) {
        // Revoke all refresh tokens for this user
        await prisma.refreshToken.updateMany({
          where: { userId: session.sub, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      } else {
        // Revoke only the current refresh token
        await prisma.refreshToken.updateMany({
          where: { tokenHash, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await prisma.auditLog.create({
        data: {
          actorId: session.sub,
          action: logoutAll ? "auth.logout.all_devices" : "auth.logout",
          entityType: "User",
          entityId: session.sub,
          ip: request.headers.get("x-forwarded-for") ?? undefined,
          userAgent: request.headers.get("user-agent") ?? undefined,
        },
      });
    }

    const response = successResponse({ loggedOut: true });
    clearAuthCookies(response as NextResponse);
    return response;
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}
