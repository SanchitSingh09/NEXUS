import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { signAccessToken, generateRefreshToken, generateOpaqueToken } from "@/lib/auth/tokens";
import { setAuthCookies } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const appUrl = process.env.APP_URL || "http://localhost:3000";
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(`${appUrl}/auth/login?error=oauth_not_configured`);
  }

  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const savedState = request.cookies.get("nexus_oauth_state")?.value;

  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(`${appUrl}/auth/login?error=oauth_state_mismatch`);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${appUrl}/api/v1/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(`${appUrl}/auth/login?error=oauth_token_exchange`);
    }

    const tokenData = await tokenRes.json();
    const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userInfoRes.ok) {
      return NextResponse.redirect(`${appUrl}/auth/login?error=oauth_userinfo`);
    }

    const profile = await userInfoRes.json();
    if (!profile.email || !profile.email_verified) {
      return NextResponse.redirect(`${appUrl}/auth/login?error=oauth_unverified_email`);
    }

    const email = String(profile.email).toLowerCase();
    let user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          fullName: profile.name || email.split("@")[0],
          avatarUrl: profile.picture || null,
          role: "citizen",
          status: "active",
          emailVerifiedAt: new Date(),
        },
      });
    } else if (user.status === "suspended" || user.deletedAt) {
      return NextResponse.redirect(`${appUrl}/auth/login?error=account_suspended`);
    } else if (!user.emailVerifiedAt) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: new Date(), status: "active" },
      });
    }

    const accessToken = await signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
    });
    const { raw: refreshRaw, hash: refreshHash, family } = generateRefreshToken();
    const { raw: csrfRaw } = generateOpaqueToken(16);

    await prisma.$transaction([
      prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: refreshHash,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          family,
          userAgent: request.headers.get("user-agent") ?? undefined,
          ip: request.headers.get("x-forwarded-for") ?? undefined,
        },
      }),
      prisma.auditLog.create({
        data: {
          actorId: user.id,
          action: "auth.login.google",
          entityType: "User",
          entityId: user.id,
        },
      }),
    ]);

    const response = NextResponse.redirect(`${appUrl}/dashboard`);
    response.cookies.delete("nexus_oauth_state");
    setAuthCookies(response, accessToken, refreshRaw, csrfRaw);
    return response;
  } catch {
    return NextResponse.redirect(`${appUrl}/auth/login?error=oauth_failed`);
  }
}
