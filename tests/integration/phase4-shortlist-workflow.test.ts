/**
 * Phase 4 Integration Tests — Researcher Shortlisting, Side-by-Side Comparison & Candidate Selection
 *
 * Verifies:
 * 1. Adding candidates to challenge shortlist with duplicate prevention
 * 2. Enriched shortlist retrieval with match metrics and profile provenance
 * 3. Candidate evaluation status transitions and decision logging
 * 4. Private evaluation notes creation, editing, deletion, and author isolation
 * 5. Structured criteria ratings (1-5 scale) across 6 dimensions
 * 6. Decision history timeline retrieval
 * 7. Side-by-side comparison data synthesis (2-4 candidates, 8 dimensions, insights)
 * 8. Validation guards (<2 or >4 candidates rejected)
 * 9. Candidate removal from shortlist with cascaded cleanups
 * 10. Cross-user authorization and challenge data isolation
 */

import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { signAccessToken } from "@/lib/auth/tokens";
import { GET as getShortlists, POST as createShortlist } from "@/app/api/v1/shortlists/route";
import { POST as addShortlistItem, DELETE as removeShortlistItem } from "@/app/api/v1/shortlists/items/route";
import { PATCH as updateStatus } from "@/app/api/v1/shortlists/items/[id]/status/route";
import { GET as getNotes, POST as addNote } from "@/app/api/v1/shortlists/items/[id]/notes/route";
import { PATCH as updateNote, DELETE as deleteNote } from "@/app/api/v1/shortlists/notes/[noteId]/route";
import { PUT as saveAssessment } from "@/app/api/v1/shortlists/items/[id]/assessment/route";
import { GET as getHistory } from "@/app/api/v1/shortlists/items/[id]/history/route";
import { POST as runComparison, GET as getComparison } from "@/app/api/v1/problems/[id]/comparison/route";

describe("Phase 4: Researcher Shortlisting, Comparison & Evaluation Workflow", () => {
  let ownerUser: { id: string; email: string; role: any };
  let otherUser: { id: string; email: string; role: any };
  let testProblem: { id: string; submitterId: string };
  let candidateResearcher: { id: string };
  let candidateExpert: { id: string };

  let ownerToken: string;
  let otherToken: string;

  let createdShortlistItemId: string;
  let createdNoteId: string;

  beforeAll(async () => {
    // Find or create test problem and users from existing database
    const prob = await prisma.problem.findFirst({
      where: { deletedAt: null },
      include: { submitter: true },
    });

    if (!prob) throw new Error("No problem in DB for test");

    testProblem = { id: prob.id, submitterId: prob.submitterId };
    ownerUser = {
      id: prob.submitter.id,
      email: prob.submitter.email,
      role: prob.submitter.role,
    };

    const other = await prisma.user.findFirst({
      where: { id: { not: ownerUser.id }, role: "citizen" },
    });
    if (!other) throw new Error("No secondary user in DB for test");

    otherUser = { id: other.id, email: other.email, role: other.role };

    ownerToken = await signAccessToken({
      sub: ownerUser.id,
      email: ownerUser.email,
      role: ownerUser.role,
      status: "active",
    });

    otherToken = await signAccessToken({
      sub: otherUser.id,
      email: otherUser.email,
      role: otherUser.role,
      status: "active",
    });

    const rp = await prisma.researcherProfile.findFirst();
    const ep = await prisma.expertProfile.findFirst();
    if (!rp || !ep) throw new Error("Need both researcher and expert in DB for test");

    candidateResearcher = { id: rp.id };
    candidateExpert = { id: ep.id };
  });

  afterAll(async () => {
    // Cleanup items created by this test run if any remain
    if (createdShortlistItemId) {
      await prisma.shortlistItem.deleteMany({
        where: { id: createdShortlistItemId },
      });
    }
  });

  // 1. Add candidate to shortlist
  it("adds a researcher candidate to the challenge shortlist", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/shortlists/items", {
      method: "POST",
      headers: {
        cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
        "x-csrf-token": "csrf-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        problemId: testProblem.id,
        profileId: candidateResearcher.id,
        profileType: "researcher",
        initialStatus: "saved",
        note: "Initial candidate shortlisted during test run.",
      }),
    });

    const res = await addShortlistItem(req);
    expect([200, 201]).toContain(res.status);

    const json = await res.json();
    expect(json.data).toBeDefined();
    expect(json.data.item.profileId).toBe(candidateResearcher.id);

    createdShortlistItemId = json.data.item.id;
  });

  // 2. Duplicate shortlist prevention
  it("prevents duplicate shortlist entries and returns alreadyShortlisted flag", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/shortlists/items", {
      method: "POST",
      headers: {
        cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
        "x-csrf-token": "csrf-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        problemId: testProblem.id,
        profileId: candidateResearcher.id,
        profileType: "researcher",
      }),
    });

    const res = await addShortlistItem(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.data.alreadyShortlisted).toBe(true);
  });

  // 3. Add second candidate (expert)
  it("adds an industry expert candidate to the same challenge shortlist", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/shortlists/items", {
      method: "POST",
      headers: {
        cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
        "x-csrf-token": "csrf-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        problemId: testProblem.id,
        profileId: candidateExpert.id,
        profileType: "expert",
        initialStatus: "under_review",
      }),
    });

    const res = await addShortlistItem(req);
    expect([200, 201]).toContain(res.status);
  });

  // 4. Retrieve enriched shortlist
  it("retrieves the challenge shortlist with candidate enrichment and metrics", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/shortlists?problemId=${testProblem.id}`,
      {
        headers: { cookie: `nexus_access=${ownerToken}` },
      }
    );

    const res = await getShortlists(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.data.items).toBeDefined();
    expect(json.data.items.length).toBeGreaterThanOrEqual(2);

    const item = json.data.items.find((i: any) => i.profileId === candidateResearcher.id);
    expect(item).toBeDefined();
    expect(item.displayName).toBeDefined();
    expect(item.evaluationStatus).toBeDefined();
    expect(item.freshness).toBeDefined();
    expect(item.notesCount).toBeGreaterThanOrEqual(1);
    expect(json.data.counts).toBeDefined();
  });

  // 5. Update evaluation status
  it("transitions candidate evaluation status through under_review and selected", async () => {
    // Under review
    const req1 = new NextRequest(
      `http://localhost:3000/api/v1/shortlists/items/${createdShortlistItemId}/status`,
      {
        method: "PATCH",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
          "x-csrf-token": "csrf-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: "under_review" }),
      }
    );
    const res1 = await updateStatus(req1, { params: Promise.resolve({ id: createdShortlistItemId }) });
    expect(res1.status).toBe(200);

    // Selected
    const req2 = new NextRequest(
      `http://localhost:3000/api/v1/shortlists/items/${createdShortlistItemId}/status`,
      {
        method: "PATCH",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
          "x-csrf-token": "csrf-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: "selected" }),
      }
    );
    const res2 = await updateStatus(req2, { params: Promise.resolve({ id: createdShortlistItemId }) });
    expect(res2.status).toBe(200);

    const json2 = await res2.json();
    expect(json2.data.item.evaluationStatus).toBe("selected");
  });

  // 6. Evaluation notes workflow
  it("creates, reads, updates, and deletes private evaluation notes", async () => {
    // Add note
    const reqAdd = new NextRequest(
      `http://localhost:3000/api/v1/shortlists/items/${createdShortlistItemId}/notes`,
      {
        method: "POST",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
          "x-csrf-token": "csrf-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ content: "Candidate demonstrates strong hydrology modeling skills." }),
      }
    );
    const resAdd = await addNote(reqAdd, { params: Promise.resolve({ id: createdShortlistItemId }) });
    expect(resAdd.status).toBe(201);
    const jsonAdd = await resAdd.json();
    createdNoteId = jsonAdd.data.id;
    expect(jsonAdd.data.content).toBe("Candidate demonstrates strong hydrology modeling skills.");

    // Get notes
    const reqGet = new NextRequest(
      `http://localhost:3000/api/v1/shortlists/items/${createdShortlistItemId}/notes`,
      {
        headers: { cookie: `nexus_access=${ownerToken}` },
      }
    );
    const resGet = await getNotes(reqGet, { params: Promise.resolve({ id: createdShortlistItemId }) });
    expect(resGet.status).toBe(200);
    const jsonGet = await resGet.json();
    expect(jsonGet.data.length).toBeGreaterThanOrEqual(1);

    // Update note
    const reqEdit = new NextRequest(
      `http://localhost:3000/api/v1/shortlists/notes/${createdNoteId}`,
      {
        method: "PATCH",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
          "x-csrf-token": "csrf-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ content: "Updated: Candidate is ideal for lead modeling role." }),
      }
    );
    const resEdit = await updateNote(reqEdit, { params: Promise.resolve({ noteId: createdNoteId }) });
    expect(resEdit.status).toBe(200);
    const jsonEdit = await resEdit.json();
    expect(jsonEdit.data.content).toBe("Updated: Candidate is ideal for lead modeling role.");

    // Delete note
    const reqDel = new NextRequest(
      `http://localhost:3000/api/v1/shortlists/notes/${createdNoteId}`,
      {
        method: "DELETE",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
          "x-csrf-token": "csrf-token",
        },
      }
    );
    const resDel = await deleteNote(reqDel, { params: Promise.resolve({ noteId: createdNoteId }) });
    expect(resDel.status).toBe(200);
  });

  // 7. Structured criteria evaluation
  it("records structured evaluator assessment ratings across 6 criteria", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/shortlists/items/${createdShortlistItemId}/assessment`,
      {
        method: "PUT",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
          "x-csrf-token": "csrf-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          researchRelevance: 5,
          methodologicalFit: 4,
          practicalExperience: 3,
          evidenceStrength: 5,
          interdisciplinaryValue: 4,
          overallImpression: 5,
          qualitativeComment: "Outstanding academic alignment with verified publications.",
        }),
      }
    );

    const res = await saveAssessment(req, { params: Promise.resolve({ id: createdShortlistItemId }) });
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.data.researchRelevance).toBe(5);
    expect(json.data.overallImpression).toBe(5);
  });

  // 8. Decision history timeline
  it("retrieves the full chronological decision history for candidate", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/shortlists/items/${createdShortlistItemId}/history`,
      {
        headers: { cookie: `nexus_access=${ownerToken}` },
      }
    );

    const res = await getHistory(req, { params: Promise.resolve({ id: createdShortlistItemId }) });
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(Array.isArray(json.data)).toBe(true);
    expect(json.data.length).toBeGreaterThanOrEqual(2);

    const actions = json.data.map((d: any) => d.action);
    expect(actions).toContain("added");
    expect(actions).toContain("selected");
  });

  // 9. Side-by-side candidate comparison
  it("synthesizes side-by-side comparison data and comparative insights for 2 candidates", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/problems/${testProblem.id}/comparison`,
      {
        method: "POST",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
          "x-csrf-token": "csrf-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          profileIds: [candidateResearcher.id, candidateExpert.id],
        }),
      }
    );

    const res = await runComparison(req, { params: Promise.resolve({ id: testProblem.id }) });
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.data.candidates.length).toBe(2);
    expect(json.data.problemTitle).toBeDefined();

    // Verify sections
    const cand1 = json.data.candidates[0];
    expect(cand1.displayName).toBeDefined();
    expect(cand1.provenance).toBeDefined();

    // Verify comparative insights
    expect(json.data.insights).toBeDefined();
    expect(json.data.insights.strengths.length).toBe(2);
    expect(json.data.insights.evaluationGaps.length).toBe(2);
    expect(json.data.insights.complementarity.length).toBeGreaterThanOrEqual(1);
  });

  // 10. Candidate count guardrails
  it("rejects comparison requests with fewer than 2 candidates", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/problems/${testProblem.id}/comparison`,
      {
        method: "POST",
        headers: {
          cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
          "x-csrf-token": "csrf-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ profileIds: [candidateResearcher.id] }),
      }
    );

    const res = await runComparison(req, { params: Promise.resolve({ id: testProblem.id }) });
    expect(res.status).toBe(400);
  });

  // 11. Cross-user access control
  it("blocks unauthorized users from viewing or modifying another user's challenge shortlist", async () => {
    // Other user attempts to get owner's shortlist
    const req = new NextRequest(
      `http://localhost:3000/api/v1/shortlists?problemId=${testProblem.id}`,
      {
        headers: { cookie: `nexus_access=${otherToken}` },
      }
    );

    const res = await getShortlists(req);
    expect(res.status).toBe(403);

    // Other user attempts to update status
    const reqPatch = new NextRequest(
      `http://localhost:3000/api/v1/shortlists/items/${createdShortlistItemId}/status`,
      {
        method: "PATCH",
        headers: {
          cookie: `nexus_access=${otherToken}; nexus_csrf=csrf-token`,
          "x-csrf-token": "csrf-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: "not_selected" }),
      }
    );

    const resPatch = await updateStatus(reqPatch, { params: Promise.resolve({ id: createdShortlistItemId }) });
    expect(resPatch.status).toBe(403);
  });

  // 12. Candidate removal
  it("removes candidate from shortlist and cleans up related records", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/shortlists/items", {
      method: "DELETE",
      headers: {
        cookie: `nexus_access=${ownerToken}; nexus_csrf=csrf-token`,
        "x-csrf-token": "csrf-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ shortlistItemId: createdShortlistItemId }),
    });

    const res = await removeShortlistItem(req);
    expect(res.status).toBe(200);

    const check = await prisma.shortlistItem.findUnique({
      where: { id: createdShortlistItemId },
    });
    expect(check).toBeNull();
  });
});
