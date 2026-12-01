import dotenv from "dotenv";
dotenv.config();

import prisma from "@/lib/db";
import { NextRequest } from "next/server";
import { GET as getProblemDetailGET } from "@/app/api/v1/problems/[id]/route";
import { signAccessToken } from "@/lib/auth/jwt-edge";

function makeRequest(url: string, cookies?: Record<string, string>) {
  const cookieHeader = cookies
    ? Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join("; ")
    : "";
  return new NextRequest(url, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
    },
  });
}

describe("Challenge Details Loading & Matches Regression Tests", () => {
  const existingChallengeId = "242c0529-83bc-4d05-9b2e-6b7d561dde0c";
  const ownerUserId = "11b847fc-a9ce-42dc-8361-a168bb4d5981";

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("successfully loads challenge 242c0529-83bc-4d05-9b2e-6b7d561dde0c with its 8 matches", async () => {
    // Generate valid session token for owner
    const token = await signAccessToken({
      sub: ownerUserId,
      email: "sanchitkv2004@gmail.com",
      role: "citizen",
      status: "active",
    });

    const req = makeRequest(`http://localhost:3000/api/v1/problems/${existingChallengeId}`, {
      nexus_access: token,
    });

    const res = await getProblemDetailGET(req, {
      params: Promise.resolve({ id: existingChallengeId }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toBeDefined();
    expect(json.data.id).toBe(existingChallengeId);
    expect(json.data.title).toBe("Inclusive Public Transportation Accessibility Assessment");
    expect(json.data.status).toBe("submitted");
    expect(json.data.visibility).toBe("public");
    expect(json.data.matches).toBeDefined();
    expect(json.data.matches.length).toBe(8);
    expect(json.data.domain).toBeDefined();
    expect(json.data.domain.slug).toBe("urban-mobility");
    expect(json.data.sdgs).toBeDefined();
    expect(json.data.sdgs.length).toBeGreaterThanOrEqual(1);
  });

  it("allows public viewing of the challenge without leaking internal or private draft fields", async () => {
    // Unauthenticated request to public challenge
    const req = makeRequest(`http://localhost:3000/api/v1/problems/${existingChallengeId}`);

    const res = await getProblemDetailGET(req, {
      params: Promise.resolve({ id: existingChallengeId }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.id).toBe(existingChallengeId);
    expect(json.data.title).toBe("Inclusive Public Transportation Accessibility Assessment");
    // Matches remain accessible to view matched collaborators count
    expect(json.data.matches.length).toBe(8);
    // Sensitive submitter email should not be exposed to unauthenticated viewers
    if (json.data.submitter) {
      expect(json.data.submitter.email).toBeUndefined();
    }
  });

  it("handles challenges with shortlists and candidate evaluations without schema errors", async () => {
    // Check whether the existing challenge has a shortlist
    const shortlists = await prisma.shortlist.findMany({
      where: { problemId: existingChallengeId },
    });
    expect(shortlists.length).toBeGreaterThan(0);

    // Verified owner access returns 200 and loads successfully
    const token = await signAccessToken({
      sub: ownerUserId,
      email: "sanchitkv2004@gmail.com",
      role: "citizen",
      status: "active",
    });

    const req = makeRequest(`http://localhost:3000/api/v1/problems/${existingChallengeId}`, {
      nexus_access: token,
    });

    const res = await getProblemDetailGET(req, {
      params: Promise.resolve({ id: existingChallengeId }),
    });

    expect(res.status).toBe(200);
  });
});
