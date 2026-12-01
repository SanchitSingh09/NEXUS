import dotenv from "dotenv";
dotenv.config();

import prisma from "@/lib/db";
import { NextRequest } from "next/server";
import { GET as getProblemsGET } from "@/app/api/v1/problems/route";
import { problemsRepository } from "@/lib/repositories/problems.repository";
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

describe("My Challenges Count & Display Consistency Regression Tests", () => {
  const targetUserId = "11b847fc-a9ce-42dc-8361-a168bb4d5981";
  const targetUserEmail = "sanchitkv2004@gmail.com";
  const expectedSubmittedId = "242c0529-83bc-4d05-9b2e-6b7d561dde0c";

  let authToken: string;

  beforeAll(async () => {
    authToken = await signAccessToken({
      sub: targetUserId,
      email: targetUserEmail,
      role: "citizen",
      status: "active",
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("verifies exact database count and status distribution for target user without fabricating data", async () => {
    const userProblems = await prisma.problem.findMany({
      where: { submitterId: targetUserId },
      select: { id: true, title: true, status: true, visibility: true },
      orderBy: { createdAt: "desc" },
    });

    expect(userProblems.length).toBe(3);

    const submitted = userProblems.filter((p) => p.status === "submitted");
    const drafts = userProblems.filter((p) => p.status === "draft");

    expect(submitted.length).toBe(1);
    expect(drafts.length).toBe(2);
    expect(submitted[0].id).toBe(expectedSubmittedId);
  });

  it("ensures problemsRepository.list with excludeDrafts=true returns only non-draft challenges", async () => {
    const result = await problemsRepository.list({
      submitterId: targetUserId,
      includePrivate: true,
      excludeDrafts: true,
      limit: 50,
    });

    expect(result.total).toBe(1);
    expect(result.data.length).toBe(1);
    expect(result.data[0].id).toBe(expectedSubmittedId);
    expect(result.data[0].status).toBe("submitted");
  });

  it("ensures problemsRepository.list with status=draft returns only draft challenges", async () => {
    const result = await problemsRepository.list({
      submitterId: targetUserId,
      includePrivate: true,
      status: "draft",
      limit: 50,
    });

    expect(result.total).toBe(2);
    expect(result.data.length).toBe(2);
    for (const item of result.data) {
      expect(item.status).toBe("draft");
    }
  });

  it("verifies GET /api/v1/problems?mine=true&excludeDrafts=true returns meta.total=1 and 1 submitted card", async () => {
    const req = makeRequest("http://localhost:3000/api/v1/problems?mine=true&excludeDrafts=true", {
      nexus_access: authToken,
    });

    const res = await getProblemsGET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.meta.pagination.total).toBe(1);
    expect(json.data.length).toBe(1);
    expect(json.data[0].id).toBe(expectedSubmittedId);
    expect(json.data[0].status).toBe("submitted");

    // Ensure 8 matches on this challenge do NOT inflate the challenge count
    expect(json.data[0]._count?.matches).toBe(8);
  });

  it("verifies GET /api/v1/problems?mine=true returns full partitionable dataset with accurate statuses", async () => {
    const req = makeRequest("http://localhost:3000/api/v1/problems?mine=true", {
      nexus_access: authToken,
    });

    const res = await getProblemsGET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.meta.pagination.total).toBe(3);
    expect(json.data.length).toBe(3);

    const submitted = json.data.filter((p: { status: string }) => p.status !== "draft");
    const drafts = json.data.filter((p: { status: string }) => p.status === "draft");

    expect(submitted.length).toBe(1);
    expect(drafts.length).toBe(2);
  });

  it("guarantees public listings automatically exclude drafts even if includePrivate is false", async () => {
    const result = await problemsRepository.list({
      includePrivate: false,
      limit: 100,
    });

    const anyDraft = result.data.find((p) => p.status === "draft");
    expect(anyDraft).toBeUndefined();
  });
});
