import crypto from "node:crypto";
import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { signAccessToken } from "@/lib/auth/tokens";
import { PATCH } from "@/app/api/v1/guided/[sessionId]/route";

describe("Phase 6 GuidedSession Persistence & Ownership Isolation", () => {
  let ownerId: string;
  let otherUserId: string;
  let ownerToken: string;
  let otherToken: string;
  let guidedId: string;
  const csrf = "phase6-csrf-token";

  beforeAll(async () => {
    const suffix = Date.now();
    const owner = await prisma.user.create({
      data: {
        email: `p6-owner-${suffix}@example.com`,
        fullName: "Phase6 Owner",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `p6-other-${suffix}@example.com`,
        fullName: "Phase6 Other",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });
    ownerId = owner.id;
    otherUserId = other.id;
    ownerToken = await signAccessToken({ sub: ownerId, email: owner.email, role: "citizen", status: "active" });
    otherToken = await signAccessToken({ sub: otherUserId, email: other.email, role: "citizen", status: "active" });

    const gs = await prisma.guidedSession.create({
      data: {
        userId: ownerId,
        originalDescription: "Unreliable cold chain in rural health centres.",
        contentFingerprint: crypto.createHash("sha256").update("cold-chain").digest("hex"),
        languageCode: "en",
      },
    });
    guidedId = gs.id;
  });

  afterAll(async () => {
    await prisma.guidedSession.deleteMany({ where: { userId: { in: [ownerId, otherUserId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherUserId] } } });
    await prisma.$disconnect();
  });

  it("blocks another user from modifying someone else's guided session", async () => {
    const req = new NextRequest(`http://localhost:3000/api/v1/guided/${guidedId}`, {
      method: "PATCH",
      headers: {
        cookie: `nexus_access=${otherToken}; nexus_csrf=${csrf}`,
        "x-csrf-token": csrf,
        "content-type": "application/json",
      },
      body: JSON.stringify({ confirmationStatus: "kept_original" }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ sessionId: guidedId }) });
    expect(res.status).toBe(403);
  });

  it("persists owner answers and confirmation status", async () => {
    const req = new NextRequest(`http://localhost:3000/api/v1/guided/${guidedId}`, {
      method: "PATCH",
      headers: {
        cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
        "x-csrf-token": csrf,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        answers: { q1: "12 clinics in coastal block" },
        confirmationStatus: "accepted_improved",
        status: "completed",
      }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ sessionId: guidedId }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.confirmationStatus).toBe("accepted_improved");
    expect(json.data.status).toBe("completed");
  });
});
