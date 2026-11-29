import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { signAccessToken } from "@/lib/auth/tokens";
import { GET as listSubmissions, POST as createSubmission } from "@/app/api/v1/submissions/route";
import {
  DELETE as deleteSubmission,
  GET as getSubmission,
  PATCH as patchSubmission,
} from "@/app/api/v1/submissions/[id]/route";
import { POST as duplicateSubmission } from "@/app/api/v1/submissions/[id]/duplicate/route";
import { POST as restoreRevision } from "@/app/api/v1/submissions/[id]/revisions/[revisionId]/restore/route";
import { POST as finalizeSubmission } from "@/app/api/v1/submissions/[id]/finalize/route";

describe("Phase 7 Drafts, Concurrency, Versioning, Duplication & Idempotent Finalization", () => {
  let ownerId: string;
  let otherId: string;
  let ownerToken: string;
  let otherToken: string;
  const csrf = "phase7-csrf-token";
  const createdIds: string[] = [];

  beforeAll(async () => {
    const suffix = Date.now();
    const owner = await prisma.user.create({
      data: {
        email: `p7-owner-${suffix}@example.com`,
        fullName: "Phase7 Owner",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `p7-other-${suffix}@example.com`,
        fullName: "Phase7 Other",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });
    ownerId = owner.id;
    otherId = other.id;
    ownerToken = await signAccessToken({ sub: ownerId, email: owner.email, role: "citizen", status: "active" });
    otherToken = await signAccessToken({ sub: otherId, email: other.email, role: "citizen", status: "active" });
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await prisma.problem.deleteMany({ where: { id: { in: createdIds } } });
    }
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherId] } } });
    await prisma.$disconnect();
  });

  it("supports autosave versioning, 409 conflict detection, non-destructive restore, duplicate, soft-delete, and idempotent finalize", async () => {
    // 1. Create draft
    const createReq = new NextRequest("http://localhost:3000/api/v1/submissions", {
      method: "POST",
      headers: {
        cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
        "x-csrf-token": csrf,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        inputMethod: "text",
        title: "Initial Water Draft",
        description: "Initial description about village handpumps having high fluoride levels.",
      }),
    });
    const createRes = await createSubmission(createReq);
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()).data;
    createdIds.push(created.id);
    expect(created.draftVersion).toBe(1);

    // 2. Cross-user access denied
    const forbiddenGet = await getSubmission(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${created.id}`, {
        headers: { cookie: `nexus_access=${otherToken}` },
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(forbiddenGet.status).toBe(403);

    // 3. Valid PATCH increments draftVersion & creates revision
    const patchReq = new NextRequest(`http://localhost:3000/api/v1/submissions/${created.id}`, {
      method: "PATCH",
      headers: {
        cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
        "x-csrf-token": csrf,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        title: "Updated Water Draft",
        description: "Updated description with 4.2 mg/L fluoride measurements across 6 wells.",
        expectedVersion: 1,
        createRevision: true,
        operationType: "manual_edit",
      }),
    });
    const patchRes = await patchSubmission(patchReq, { params: Promise.resolve({ id: created.id }) });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()).data;
    expect(patched.draftVersion).toBe(2);

    // 4. Stale expectedVersion triggers 409 VERSION_CONFLICT
    const conflictReq = new NextRequest(`http://localhost:3000/api/v1/submissions/${created.id}`, {
      method: "PATCH",
      headers: {
        cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
        "x-csrf-token": csrf,
        "content-type": "application/json",
      },
      body: JSON.stringify({ title: "Stale Overwrite", expectedVersion: 1 }),
    });
    const conflictRes = await patchSubmission(conflictReq, { params: Promise.resolve({ id: created.id }) });
    expect(conflictRes.status).toBe(409);

    // 5. Fetch revisions & restore v1 non-destructively
    const detailRes = await getSubmission(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${created.id}`, {
        headers: { cookie: `nexus_access=${ownerToken}` },
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    const detail = (await detailRes.json()).data;
    const v1Rev = detail.draftRevisions.find((r: { versionNumber: number }) => r.versionNumber === 1);
    expect(v1Rev).toBeDefined();

    const restoreRes = await restoreRevision(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${created.id}/revisions/${v1Rev.id}/restore`, {
        method: "POST",
        headers: { cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`, "x-csrf-token": csrf },
      }),
      { params: Promise.resolve({ id: created.id, revisionId: v1Rev.id }) }
    );
    expect(restoreRes.status).toBe(200);
    const restored = (await restoreRes.json()).data;
    expect(restored.title).toBe("Initial Water Draft");
    expect(restored.draftVersion).toBe(3);

    // 6. Duplicate & soft-delete duplicate
    const dupRes = await duplicateSubmission(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${created.id}/duplicate`, {
        method: "POST",
        headers: { cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`, "x-csrf-token": csrf },
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(dupRes.status).toBe(201);
    const dup = (await dupRes.json()).data;
    createdIds.push(dup.id);
    expect(dup.title).toContain("(Copy)");

    const delRes = await deleteSubmission(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${dup.id}`, {
        method: "DELETE",
        headers: { cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`, "x-csrf-token": csrf },
      }),
      { params: Promise.resolve({ id: dup.id }) }
    );
    expect(delRes.status).toBe(200);

    // Soft-deleted draft is excluded from list
    const listRes = await listSubmissions(
      new NextRequest("http://localhost:3000/api/v1/submissions?status=draft", {
        headers: { cookie: `nexus_access=${ownerToken}` },
      })
    );
    const list = (await listRes.json()).data as Array<{ id: string }>;
    expect(list.some((x) => x.id === dup.id)).toBe(false);

    // 7. Idempotent finalize
    const idempKey = `finalize-${created.id}-${Date.now()}`;
    const finPayload = {
      idempotencyKey: idempKey,
      title: "Finalized Water Challenge",
      description: "Finalized description of fluoride contamination in rural village handpumps.",
      urgency: "high",
      stakeholders: ["Villagers"],
      sdgTags: [6],
      visibility: "public",
    };
    const fin1 = await finalizeSubmission(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${created.id}/finalize`, {
        method: "POST",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        body: JSON.stringify(finPayload),
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(fin1.status).toBe(200);
    const fin1Data = (await fin1.json()).data;
    expect(fin1Data.status).toBe("submitted");
    expect(fin1Data.idempotentReplay).toBe(false);

    const fin2 = await finalizeSubmission(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${created.id}/finalize`, {
        method: "POST",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
          "x-csrf-token": csrf,
          "content-type": "application/json",
        },
        body: JSON.stringify(finPayload),
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(fin2.status).toBe(200);
    expect((await fin2.json()).data.idempotentReplay).toBe(true);
  });
});
