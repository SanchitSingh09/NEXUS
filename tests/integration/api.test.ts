import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { POST as signupPOST } from "@/app/api/v1/auth/signup/route";
import { POST as verifyPOST } from "@/app/api/v1/auth/verify-email/route";
import { POST as loginPOST } from "@/app/api/v1/auth/login/route";
import { POST as refreshPOST } from "@/app/api/v1/auth/refresh/route";
import { POST as logoutPOST } from "@/app/api/v1/auth/logout/route";
import { GET as listProblemsGET, POST as createProblemPOST } from "@/app/api/v1/problems/route";
import { GET as listUsersGET } from "@/app/api/v1/users/route";
import { getDevEmails } from "@/lib/auth/dev-mailbox";

// Integration tests that create database records MUST run against an isolated test database (TEST_DATABASE_URL)
// to protect the development database from fixture pollution.
const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);
const testSuite = hasTestDb ? describe : describe.skip;

const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.TEST_DATABASE_URL || "postgresql://nexus:nexus@localhost:5432/nexus_match_test" },
  },
});

function makeJsonRequest(url: string, method: string, body?: unknown, cookies?: Record<string, string>, headers?: Record<string, string>) {
  const cookieHeader = cookies
    ? Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join("; ")
    : "";
  return new NextRequest(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
      ...(headers || {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

testSuite("API Integration Tests (isolated test database)", () => {
  const testEmail = `integration.${Date.now()}@example.com`;
  const testPassword = "StrongTestPassword@2026!";

  async function cleanUpTestUser(email: string) {
    try {
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) return;
      const problems = await prisma.problem.findMany({ where: { submitterId: user.id }, select: { id: true } });
      const problemIds = problems.map((p) => p.id);
      await prisma.auditLog.deleteMany({ where: { actorId: user.id } });
      await prisma.refreshToken.deleteMany({ where: { userId: user.id } });
      await prisma.emailVerificationToken.deleteMany({ where: { userId: user.id } });
      if (problemIds.length > 0) {
        await prisma.problemSdg.deleteMany({ where: { problemId: { in: problemIds } } });
        await prisma.problem.deleteMany({ where: { id: { in: problemIds } } });
      }
      await prisma.user.deleteMany({ where: { id: user.id } });
    } catch {
      // Ignored in cleanup
    }
  }

  beforeAll(async () => {
    await cleanUpTestUser(testEmail);
  });

  afterAll(async () => {
    await cleanUpTestUser(testEmail);
    await prisma.$disconnect();
  });

  it("completes signup -> verify -> login -> refresh rotation & reuse detection -> logout", async () => {
    // 1. Signup
    const signupRes = await signupPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/signup", "POST", {
        email: testEmail,
        password: testPassword,
        fullName: "Integration Tester",
        role: "citizen",
      })
    );
    expect(signupRes.status).toBe(201);

    // 2. Extract verification token from dev mailbox
    await new Promise((r) => setTimeout(r, 100));
    const mails = getDevEmails();
    const verifyMail = mails.find((m) => m.to === testEmail);
    expect(verifyMail).toBeDefined();
    const tokenMatch = verifyMail!.text.match(/token=([a-f0-9]+)/);
    expect(tokenMatch).not.toBeNull();
    const verifyToken = tokenMatch![1];

    // 3. Verify email
    const verifyRes = await verifyPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/verify-email", "POST", {
        token: verifyToken,
      })
    );
    expect(verifyRes.status).toBe(200);

    // 4. Login
    const loginRes = await loginPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/login", "POST", {
        email: testEmail,
        password: testPassword,
      })
    );
    expect(loginRes.status).toBe(200);
    const accessCookie = loginRes.cookies.get("nexus_access")?.value;
    const refreshCookie1 = loginRes.cookies.get("nexus_refresh")?.value;
    const csrfCookie1 = loginRes.cookies.get("nexus_csrf")?.value;
    expect(accessCookie).toBeTruthy();
    expect(refreshCookie1).toBeTruthy();
    expect(csrfCookie1).toBeTruthy();

    // 5. Role enforcement: citizen cannot access admin /users
    const adminRes = await listUsersGET(
      makeJsonRequest("http://localhost:3000/api/v1/users", "GET", undefined, {
        nexus_access: accessCookie!,
      })
    );
    expect(adminRes.status).toBe(403);

    // 6. Create problem as verified citizen
    const createProbRes = await createProblemPOST(
      makeJsonRequest(
        "http://localhost:3000/api/v1/problems",
        "POST",
        {
          title: "Integration Test Clean Water Sensor",
          description: "Testing end-to-end problem creation with real PostgreSQL persistence and CSRF validation.",
          urgency: "high",
          geography: "Test District",
          stakeholders: ["Community"],
          sdgNumbers: [6],
          visibility: "public",
          status: "submitted",
        },
        { nexus_access: accessCookie!, nexus_csrf: csrfCookie1! },
        { "x-csrf-token": csrfCookie1! }
      )
    );
    expect(createProbRes.status).toBe(201);

    // 7. Filter problems list
    const listRes = await listProblemsGET(
      makeJsonRequest("http://localhost:3000/api/v1/problems?urgency=high&limit=5", "GET")
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(Array.isArray(listJson.data)).toBe(true);

    // 8. Refresh rotation
    const refreshRes = await refreshPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/refresh", "POST", undefined, {
        nexus_refresh: refreshCookie1!,
      })
    );
    expect(refreshRes.status).toBe(200);
    const refreshCookie2 = refreshRes.cookies.get("nexus_refresh")?.value;
    expect(refreshCookie2).toBeTruthy();
    expect(refreshCookie2).not.toBe(refreshCookie1);

    // 9. Replay old refresh token -> must return 401 TOKEN_REUSE and revoke family
    const replayRes = await refreshPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/refresh", "POST", undefined, {
        nexus_refresh: refreshCookie1!,
      })
    );
    expect(replayRes.status).toBe(401);

    // 10. Newly rotated token should also be revoked now
    const afterRevokeRes = await refreshPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/refresh", "POST", undefined, {
        nexus_refresh: refreshCookie2!,
      })
    );
    expect(afterRevokeRes.status).toBe(401);

    // 11. Logout
    const logoutRes = await logoutPOST(
      makeJsonRequest("http://localhost:3000/api/v1/auth/logout", "POST", undefined, {
        nexus_access: accessCookie!,
      })
    );
    expect(logoutRes.status).toBe(200);
  });
});
