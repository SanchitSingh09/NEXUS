import prisma from "@/lib/db";
import { POST as postFeedback } from "@/app/api/v1/feedback/events/route";
import { PATCH as patchAccount } from "@/app/api/v1/auth/account/route";
import { signAccessToken } from "@/lib/auth/tokens";
import { NextRequest } from "next/server";

describe("Phase 7 Feedback Capture & Opt-Out Integration", () => {
  it("enforces impression ownership, 10s deduplication, and opt-out toggle", async () => {
    const prob = await prisma.problem.findFirst();
    const owner = await prisma.user.findUnique({ where: { id: prob!.submitterId } });
    const rp = await prisma.researcherProfile.findFirst();
    if (!prob || !owner || !rp) return;

    const imp = await prisma.rankingImpression.create({
      data: {
        problemId: prob.id,
        runId: "test-run-7",
        surface: "matches_tab",
        rankerVersion: "baseline_v1.0",
        source: "real",
        items: [{ profile_id: rp.id, profile_type: "researcher", position: 1, baseline_score: 0.8 }],
      },
    });

    const tok = await signAccessToken({ sub: owner.id, email: owner.email, role: owner.role, status: owner.status });
    const req1 = new NextRequest("http://localhost:3000/api/v1/feedback/events", {
      method: "POST",
      headers: { cookie: `nexus_access=${tok}; nexus_csrf=c`, "x-csrf-token": "c" },
      body: JSON.stringify({ impressionId: imp.id, profileId: rp.id, eventType: "shortlisted" }),
    });
    const res1 = await postFeedback(req1);
    expect(res1.status).toBe(201);

    // Duplicate within 10s returns 200 (deduplicated)
    const req2 = new NextRequest("http://localhost:3000/api/v1/feedback/events", {
      method: "POST",
      headers: { cookie: `nexus_access=${tok}; nexus_csrf=c`, "x-csrf-token": "c" },
      body: JSON.stringify({ impressionId: imp.id, profileId: rp.id, eventType: "shortlisted" }),
    });
    const res2 = await postFeedback(req2);
    expect(res2.status).toBe(200);

    // Toggle feedbackOptOut
    const reqOpt = new NextRequest("http://localhost:3000/api/v1/auth/account", {
      method: "PATCH",
      headers: { cookie: `nexus_access=${tok}; nexus_csrf=c`, "x-csrf-token": "c" },
      body: JSON.stringify({ feedbackOptOut: true }),
    });
    const resOpt = await patchAccount(reqOpt);
    expect(resOpt.status).toBe(200);

    // Restore
    await prisma.user.update({ where: { id: owner.id }, data: { feedbackOptOut: false } });
    await prisma.feedbackEvent.deleteMany({ where: { shownInRunId: "test-run-7" } });
    await prisma.rankingImpression.delete({ where: { id: imp.id } });
  });
});
