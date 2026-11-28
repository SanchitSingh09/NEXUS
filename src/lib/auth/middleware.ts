import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "./session";

export type UserRole = "citizen" | "researcher" | "expert" | "admin";

const PROTECTED_ROUTES: Record<string, UserRole[]> = {
  "/dashboard": ["citizen", "researcher", "expert", "admin"],
  "/problems/new": ["citizen", "researcher", "expert", "admin"],
  "/profile": ["researcher", "expert"],
  "/admin": ["admin"],
};

export async function authMiddleware(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;

  const matchedRoute = Object.keys(PROTECTED_ROUTES).find((route) =>
    pathname.startsWith(route)
  );

  if (!matchedRoute) return null;

  const session = await getSessionFromRequest(request);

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
