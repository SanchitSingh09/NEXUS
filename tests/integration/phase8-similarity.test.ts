import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { signAccessToken } from "@/lib/auth/tokens";
import { GET as getRelated } from "@/app/api/v1/problems/[id]/related/route";
import { POST as postFeedback } from "@/app/api/v1/relationships/[relationshipId]/feedback/route";

describe("Phase 8 Challenge Relationships, Privacy Isolation & Feedback", () => {
  let ownerId: string;
  let otherId: string;
  let ownerToken: string;
  let otherToken: string;
  let publicSrcId: string;
  let privateTargetId: string;
  let publicTargetId: string;
  let relPrivateId: string;
  let relPublicId: string;
  const csrf = "phase8-csrf-token";

  beforeAll(async () => {
    const suffix = Date.now();
    const owner = await prisma.user.create({
      data: {
        email: `p8-owner-${suffix}@example.com`,
        fullName: "Phase8 Owner",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `p8-other-${suffix}@example.com`,
        fullName: "Phase8 Other",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });
    ownerId = owner.id;
    otherId = other.id;
    ownerToken = await signAccessToken({ sub: ownerId, email: owner.email, role: "citizen", status: "active" });
    otherToken = await signAccessToken({ sub: otherId, email: other.email, role: "citizen", status: "active" });

    const src = await prisma.problem.create({
      data: {
        submitterId: ownerId,
        title: "Public Source Challenge",
        description: "Coastal salinity intrusion in agricultural wells.",
        visibility: "public",
        status: "submitted",
      },
    });
    const privTgt = await prisma.problem.create({
      data: {
        submitterId: ownerId,
        title: "Secret Private Target",
        description: "Private internal water audit.",
        visibility: "private",
        status: "submitted",
      },
    });
    const pubTgt = await prisma.problem.create({
      data: {
        submitterId: ownerId,
        title: "Public Related Target",
        description: "Brackish groundwater desalination in coastal farms.",
        visibility: "public",
        status: "submitted",
      },
    });

    publicSrcId = src.id;
    privateTargetId = privTgt.id;
    publicTargetId = pubTgt.id;

    const r1 = await prisma.challengeRelationship.create({
      data: {
        sourceProblemId: publicSrcId,
        targetProblemId: privateTargetId,
        relationshipType: "closely_related",
      },
    });
    const r2 = await prisma.challengeRelationship.create({
      data: {
        sourceProblemId: publicSrcId,
        targetProblemId: publicTargetId,
        relationshipType: "complementary",
      },
    });
    relPrivateId = r1.id;
    relPublicId = r2.id;
  });

  afterAll(async () => {
    await prisma.problem.deleteMany({ where: { id: { in: [publicSrcId, privateTargetId, publicTargetId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherId] } } });
    await prisma.$disconnect();
  });

  it("excludes private target challenges from unauthorized viewers", async () => {
    const resOther = await getRelated(
      new NextRequest(`http://localhost:3000/api/v1/problems/${publicSrcId}/related`, {
        headers: { cookie: `nexus_access=${otherToken}` },
      }),
      { params: Promise.resolve({ id: publicSrcId }) }
    );
    expect(resOther.status).toBe(200);
    const itemsOther = (await resOther.json()).data as Array<{ targetProblemId: string }>;
    expect(itemsOther.some((x) => x.targetProblemId === privateTargetId)).toBe(false);
    expect(itemsOther.some((x) => x.targetProblemId === publicTargetId)).toBe(true);

    const resOwner = await getRelated(
      new NextRequest(`http://localhost:3000/api/v1/problems/${publicSrcId}/related`, {
        headers: { cookie: `nexus_access=${ownerToken}` },
      }),
      { params: Promise.resolve({ id: publicSrcId }) }
    );
    const itemsOwner = (await resOwner.json()).data as Array<{ targetProblemId: string }>;
    expect(itemsOwner.some((x) => x.targetProblemId === privateTargetId)).toBe(true);
  });

  it("persists relationship feedback and updates reviewStatus", async () => {
    const fbRes = await postFeedback(
      new NextRequest(`http://localhost:3000/api/v1/relationships/${relPublicId}/feedback`, {
        method: "POST",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          feedbackType: "useful_collaboration",
          reviewStatus: "collaboration_requested",
        }),
      }),
      { params: Promise.resolve({ relationshipId: relPublicId }) }
    );
    expect(fbRes.status).toBe(200);

    const updatedRel = await prisma.challengeRelationship.findUnique({ where: { id: relPublicId } });
    expect(updatedRel?.reviewStatus).toBe("collaboration_requested");

    // Unauthorized user cannot submit feedback on private relationship
    const denyFb = await postFeedback(
      new NextRequest(`http://localhost:3000/api/v1/relationships/${relPrivateId}/feedback`, {
        method: "POST",
        headers: {
          cookie: `nexus_access=${otherToken}; nexus_csrf=${csrf}`,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        body: JSON.stringify({ feedbackType: "relevant" }),
      }),
      { params: Promise.resolve({ relationshipId: relPrivateId }) }
    );
    expect(denyFb.status).toBe(403);
  });
});
