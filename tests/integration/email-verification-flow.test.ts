import { sanitizeRelativeRedirect } from "@/lib/auth/email";
import { maskEmailAddress } from "@/components/auth/EmailVerificationGate";
import { POST as resendVerificationPost } from "@/app/api/v1/auth/resend-verification/route";
import { NextRequest } from "next/server";

describe("Submit Challenge Email Verification Flow", () => {
  test("sanitizeRelativeRedirect allows safe relative paths and blocks open redirects", () => {
    expect(sanitizeRelativeRedirect("/problems/new")).toBe("/problems/new");
    expect(sanitizeRelativeRedirect("/dashboard")).toBe("/dashboard");
    expect(sanitizeRelativeRedirect("//evil.example.com")).toBeNull();
    expect(sanitizeRelativeRedirect("https://evil.example.com")).toBeNull();
    expect(sanitizeRelativeRedirect(null)).toBeNull();
  });

  test("maskEmailAddress obscures local part while keeping domain visible", () => {
    expect(maskEmailAddress("sanchitkv2004@gmail.com")).toBe("sa******@gmail.com");
    expect(maskEmailAddress("ab@example.org")).toBe("a*@example.org");
  });

  test("POST /api/v1/auth/resend-verification rejects unauthenticated requests", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ next: "/problems/new" }),
    });
    const res = await resendVerificationPost(req);
    expect(res.status).toBe(401);
  });
});
