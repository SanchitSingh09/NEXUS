import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { hashToken, generateRefreshToken, signAccessToken, generateOpaqueToken } from "@/lib/auth/tokens";
import { getRefreshToken, setAuthCookies, clearAuthCookies } from "@/lib/auth/session";
import { successResponse, Errors } from "@/lib/api/response";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const rawRefreshToken = getRefreshToken(request);

    if (!rawRefreshToken) {
      return Errors.UNAUTHORIZED();
    }

    const tokenHash = hashToken(rawRefreshToken);

    const storedToken = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, email: true, role: true, status: true, deletedAt: true } } },
    });

    if (!storedToken) {
      return Errors.UNAUTHORIZED();
    }

    // Token reuse detection: if revoked, check grace window for concurrent in-flight requests
    if (storedToken.revokedAt) {
      const gracePeriodMs = process.env.NODE_ENV === "test" ? 0 : 30 * 1000;
      const isWithinGrace =
        gracePeriodMs > 0 &&
        Boolean(storedToken.replacedBy) &&
        Date.now() - storedToken.revokedAt.getTime() < gracePeriodMs;

      if (isWithinGrace && storedToken.replacedBy) {
        const replacement = await prisma.refreshToken.findUnique({
          where: { tokenHash: storedToken.replacedBy },
        });

        const activeUser = storedToken.user;
        if (
          replacement &&
          !replacement.revokedAt &&
          replacement.expiresAt > new Date() &&
          activeUser &&
          !activeUser.deletedAt &&
          activeUser.status !== "suspended"
        ) {
          const accessToken = await signAccessToken({
            sub: activeUser.id,
            email: activeUser.email,
            role: activeUser.role,
            status: activeUser.status,
          });

          const response = successResponse({ refreshed: true, grace: true });
          response.cookies.set("nexus_access", accessToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: 15 * 60,
          });
          return response;
        }
      }

      // Beyond grace window: genuine token reuse attack detected, revoke whole family
      await prisma.refreshToken.updateMany({
        where: { family: storedToken.family },
        data: { revokedAt: new Date() },
      });

      await prisma.auditLog.create({
        data: {
          actorId: storedToken.userId,
          action: "auth.refresh_token.reuse_detected",
          entityType: "User",
          entityId: storedToken.userId,
          meta: { family: storedToken.family },
          ip: request.headers.get("x-forwarded-for") ?? undefined,
          userAgent: request.headers.get("user-agent") ?? undefined,
        },
      });

      const response = NextResponse.json(
        { error: { code: "TOKEN_REUSE", message: "Security event detected. Please log in again.", requestId: "" } },
        { status: 401 }
      );
      clearAuthCookies(response);
      return response;
    }

    // Check expiry
    if (storedToken.expiresAt < new Date()) {
      const response = Errors.UNAUTHORIZED();
      clearAuthCookies(response as NextResponse);
      return response;
    }

    // Check user is still valid
    const user = storedToken.user;
    if (!user || user.deletedAt || user.status === "suspended") {
      return Errors.UNAUTHORIZED();
    }

    // Rotate: revoke old, issue new
    const { raw: newRefreshRaw, hash: newRefreshHash } = generateRefreshToken();
    const { raw: csrfRaw } = generateOpaqueToken(16);

    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { revokedAt: new Date(), replacedBy: newRefreshHash },
      }),
      prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: newRefreshHash,
          expiresAt: storedToken.expiresAt, // keep same expiry as original
          userAgent: request.headers.get("user-agent") ?? undefined,
          ip: request.headers.get("x-forwarded-for") ?? undefined,
          family: storedToken.family,
        },
      }),
    ]);

    const accessToken = await signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
    });

    const response = successResponse({ refreshed: true });
    setAuthCookies(response as NextResponse, accessToken, newRefreshRaw, csrfRaw);
    return response;
  } catch (error) {
    return Errors.INTERNAL(error);
  }
}
