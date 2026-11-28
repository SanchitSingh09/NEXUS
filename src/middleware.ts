import { NextRequest, NextResponse } from "next/server";
import { authMiddleware } from "@/lib/auth/middleware";

export async function middleware(request: NextRequest) {
  const authResult = await authMiddleware(request);
  if (authResult) return authResult;
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/v1/auth/.*|auth/.*|$).*)",
  ],
};
