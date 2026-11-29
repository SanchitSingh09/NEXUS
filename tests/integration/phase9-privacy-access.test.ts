import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { signAccessToken } from "@/lib/auth/tokens";
import { evaluateProblemAccess, sanitizeProblemForViewer } from "@/lib/privacy/policy";
import { detectPotentialPii } from "@/lib/privacy/pii";
import { POST as inviteCollaborator } from "@/app/api/v1/problems/[id]/collaborators/route";
import { DELETE as revokeCollaborator } from "@/app/api/v1/problems/[id]/collaborators/[collabId]/route";
import { POST as upsertConsent } from "@/app/api/v1/privacy/consents/route";
import { POST as createExport } from "@/app/api/v1/privacy/exports/route";
import { GET as downloadExport } from "@/app/api/v1/privacy/exports/[exportId]/route";
import { GET as getAsset } from "@/app/api/v1/submissions/[id]/assets/[assetId]/route";

describe("Phase 9 Privacy, Access Control, Consent, Exports & Cross-Tenant Isolation", () => {
  let ownerId: string;
  let collabIdUser: string;
  let otherOrgUserId: string;
  let ownerToken: string;
  let collabToken: string;
  let otherOrgToken: string;
  let problemId: string;
  let assetId: string;
  const csrf = "phase9-csrf-token";

  beforeAll(async () => {
    const s = Date.now();
    const owner = await prisma.user.create({
      data: {
        email: `p9-owner-${s}@example.com`,
        fullName: "Phase9 Owner",
        role: "citizen",
        status: "active",
        organisationId: "org-alpha",
        emailVerifiedAt: new Date(),
      },
    });
    const collab = await prisma.user.create({
      data: {
        email: `p9-collab-${s}@example.com`,
        fullName: "Phase9 Collab",
        role: "researcher",
        status: "active",
        organisationId: "org-alpha",
        emailVerifiedAt: new Date(),
      },
    });
    const otherOrg = await prisma.user.create({
      data: {
        email: `p9-otherorg-${s}@example.com`,
        fullName: "Phase9 OtherOrg",
        role: "citizen",
        status: "active",
        organisationId: "org-beta",
        emailVerifiedAt: new Date(),
      },
    });

    ownerId = owner.id;
    collabIdUser = collab.id;
    otherOrgUserId = otherOrg.id;
    ownerToken = await signAccessToken({ sub: ownerId, email: owner.email, role: "citizen", status: "active" });
    collabToken = await signAccessToken({ sub: collabIdUser, email: collab.email, role: "researcher", status: "active" });
    otherOrgToken = await signAccessToken({ sub: otherOrgUserId, email: otherOrg.email, role: "citizen", status: "active" });

    const prob = await prisma.problem.create({
      data: {
        submitterId: ownerId,
        title: "Restricted Clean Water Challenge",
        description: "Detailed water quality measurements.",
        visibility: "restricted_collaboration",
        status: "submitted",
        organisationId: "org-alpha",
      },
    });
    problemId = prob.id;

    const asset = await prisma.submissionAsset.create({
      data: {
        problemId,
        ownerId,
        originalFilename: "private-notes.txt",
        storageKey: `${problemId}/p9-test-asset.txt`,
        mimeType: "text/plain",
        extension: "txt",
        sizeBytes: 12,
        sha256: `sha-p9-${s}`,
        inputCategory: "document",
      },
    });
    assetId = asset.id;
  });

  afterAll(async () => {
    await prisma.problem.deleteMany({ where: { id: problemId } });
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, collabIdUser, otherOrgUserId] } } });
    await prisma.$disconnect();
  });

  it("enforces centralized permission matrix and field-level sanitization", () => {
    const orgProb = {
      id: "p1",
      submitterId: "u1",
      visibility: "organisation_only",
      status: "submitted",
      organisationId: "org-alpha",
    };
    expect(evaluateProblemAccess({ id: "u2", role: "citizen", organisationId: "org-alpha" }, orgProb, null, "view").allowed).toBe(true);
    expect(evaluateProblemAccess({ id: "u3", role: "citizen", organisationId: "org-beta" }, orgProb, null, "view").allowed).toBe(false);

    // Collaborators cannot manage visibility or delete
    const collabGrant = { status: "accepted", permissionLevel: "edit" };
    expect(evaluateProblemAccess({ id: "u2", role: "researcher" }, orgProb, collabGrant, "edit").allowed).toBe(true);
    expect(evaluateProblemAccess({ id: "u2", role: "researcher" }, orgProb, collabGrant, "manage_visibility").allowed).toBe(false);
    expect(evaluateProblemAccess({ id: "u2", role: "researcher" }, orgProb, collabGrant, "delete").allowed).toBe(false);

    // Public viewer sanitization strips raw source text & submitter email
    const pubProb = { id: "p2", submitterId: "u1", visibility: "public", status: "submitted" };
    const pubDecision = evaluateProblemAccess(null, pubProb, null, "view");
    expect(pubDecision.allowed).toBe(true);
    const sanitized = sanitizeProblemForViewer(
      {
        title: "Public Title",
        originalText: "Private raw note",
        submitter: { fullName: "Alice", email: "alice@example.com" },
        submissionAssets: [{ id: "a1" }],
      },
      pubDecision
    );
    expect(sanitized.originalText).toBeUndefined();
    expect((sanitized.submitter as { email?: string }).email).toBeUndefined();
    expect(sanitized.submissionAssets).toBeUndefined();
  });

  it("detects potential PII locally before publication", () => {
    const findings = detectPotentialPii("Contact me at jane.doe@example.org or +1 555-234-5678.");
    expect(findings.some((f) => f.kind === "email")).toBe(true);
    expect(findings.some((f) => f.kind === "phone")).toBe(true);
  });

  it("immediately blocks attachment access after collaborator revocation", async () => {
    const collabUser = await prisma.user.findUnique({ where: { id: collabIdUser }, select: { email: true } });
    const invRes = await inviteCollaborator(
      new NextRequest(`http://localhost:3000/api/v1/problems/${problemId}/collaborators`, {
        method: "POST",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        body: JSON.stringify({ email: collabUser!.email, permissionLevel: "view" }),
      }),
      { params: Promise.resolve({ id: problemId }) }
    );
    expect(invRes.status).toBe(201);
    const collabRecord = (await invRes.json()).data;

    // Cross-org user is denied
    const crossOrgGet = await getAsset(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${problemId}/assets/${assetId}`, {
        headers: { cookie: `nexus_access=${otherOrgToken}` },
      }),
      { params: Promise.resolve({ id: problemId, assetId }) }
    );
    expect(crossOrgGet.status).toBe(403);

    // Revoke collaborator
    const revRes = await revokeCollaborator(
      new NextRequest(`http://localhost:3000/api/v1/problems/${problemId}/collaborators/${collabRecord.id}`, {
        method: "DELETE",
        headers: { cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`, "x-csrf-token": csrf },
      }),
      { params: Promise.resolve({ id: problemId, collabId: collabRecord.id }) }
    );
    expect(revRes.status).toBe(200);

    // Revoked collaborator immediately blocked from attachment endpoint
    const revokedGet = await getAsset(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${problemId}/assets/${assetId}`, {
        headers: { cookie: `nexus_access=${collabToken}` },
      }),
      { params: Promise.resolve({ id: problemId, assetId }) }
    );
    expect(revokedGet.status).toBe(403);
  });

  it("persists consent withdrawal and protects data exports by ownership", async () => {
    const conRes = await upsertConsent(
      new NextRequest("http://localhost:3000/api/v1/privacy/consents", {
        method: "POST",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        body: JSON.stringify({ purpose: "gemini_challenge_analysis", status: "withdrawn" }),
      })
    );
    expect(conRes.status).toBe(200);
    expect((await conRes.json()).data.status).toBe("withdrawn");

    const expRes = await createExport(
      new NextRequest("http://localhost:3000/api/v1/privacy/exports", {
        method: "POST",
        headers: { cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`, "x-csrf-token": csrf },
      })
    );
    expect(expRes.status).toBe(201);
    const expId = (await expRes.json()).data.id;

    // Cross-user export download denied
    const denyDl = await downloadExport(
      new NextRequest(`http://localhost:3000/api/v1/privacy/exports/${expId}`, {
        headers: { cookie: `nexus_access=${otherOrgToken}` },
      }),
      { params: Promise.resolve({ exportId: expId }) }
    );
    expect(denyDl.status).toBe(403);

    // Owner export download succeeds
    const okDl = await downloadExport(
      new NextRequest(`http://localhost:3000/api/v1/privacy/exports/${expId}`, {
        headers: { cookie: `nexus_access=${ownerToken}` },
      }),
      { params: Promise.resolve({ exportId: expId }) }
    );
    expect(okDl.status).toBe(200);
  });
});
