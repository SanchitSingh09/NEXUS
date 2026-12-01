import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "./session";
import { verifyAccessToken } from "./jwt-edge";

export type UserRole = "citizen" | "researcher" | "expert" | "admin";

const PROTECTED_ROUTES: Record<string, UserRole[]> = {
  "/dashboard": ["citizen", "researcher", "expert", "admin"],
  "/my-problems": ["citizen", "researcher", "expert", "admin"],
  "/drafts": ["citizen", "researcher", "expert", "admin"],
  "/problems/new": ["citizen", "researcher", "expert", "admin"],
  "/account-settings": ["citizen", "researcher", "expert", "admin"],
  "/notifications": ["citizen", "researcher", "expert", "admin"],
  "/teams": ["citizen", "researcher", "expert", "admin"],
  "/profile": ["researcher", "expert"],
  "/admin": ["admin"],
};

export async function authMiddleware(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;

  const matchedRoute = Object.keys(PROTECTED_ROUTES).find((route) =>
    pathname.startsWith(route)
  );

  if (!matchedRoute) return null;

  let session = await getSessionFromRequest(request);
  let refreshedResponse: NextResponse | null = null;

  // If access token is expired or missing, attempt silent refresh if refresh token cookie exists
  if (!session) {
    const refreshCookie = request.cookies.get("nexus_refresh")?.value;
    if (refreshCookie) {
      try {
        const refreshUrl = new URL("/api/v1/auth/refresh", request.url);
        const incomingCookie = request.headers.get("cookie") || "";
        const cookieHeader = incomingCookie.includes("nexus_refresh=")
          ? incomingCookie
          : `${incomingCookie ? `${incomingCookie}; ` : ""}nexus_refresh=${encodeURIComponent(refreshCookie)}`;
        const refreshRes = await fetch(refreshUrl, {
          method: "POST",
          headers: {
            cookie: cookieHeader,
          },
        });

        if (refreshRes.ok) {
          const setCookieHeaders: string[] = typeof refreshRes.headers.getSetCookie === "function"
            ? refreshRes.headers.getSetCookie()
            : [refreshRes.headers.get("set-cookie") || ""].filter(Boolean);

          let newAccessToken: string | null = null;
          for (const header of setCookieHeaders) {
            const match = header.match(/nexus_access=([^;]+)/);
            if (match) {
              newAccessToken = decodeURIComponent(match[1]);
              break;
            }
          }

          if (newAccessToken) {
            const newSession = await verifyAccessToken(newAccessToken);
            if (newSession) {
              session = newSession;

              const allowedRoles = PROTECTED_ROUTES[matchedRoute];
              if (!allowedRoles.includes(session.role as UserRole)) {
                return NextResponse.redirect(new URL("/403", request.url));
              }

              const requestHeaders = new Headers(request.headers);
              const existingCookies = request.headers.get("cookie") || "";
              const updatedCookies = existingCookies.includes("nexus_access=")
                ? existingCookies.replace(/nexus_access=[^;]+/, `nexus_access=${newAccessToken}`)
                : `${existingCookies}; nexus_access=${newAccessToken}`;
              requestHeaders.set("cookie", updatedCookies);

              refreshedResponse = NextResponse.next({
                request: {
                  headers: requestHeaders,
                },
              });

              for (const header of setCookieHeaders) {
                if (header) {
                  refreshedResponse.headers.append("set-cookie", header);
                }
              }

              return refreshedResponse;
            }
          }
        }
      } catch (err) {
        console.error("[authMiddleware] Silent token refresh error:", err);
      }
    }
  }

  if (!session) {
    const loginUrl = new URL("/auth/login", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const allowedRoles = PROTECTED_ROUTES[matchedRoute];
  if (!allowedRoles.includes(session.role as UserRole)) {
    return NextResponse.redirect(new URL("/403", request.url));
  }

  return null;
}
