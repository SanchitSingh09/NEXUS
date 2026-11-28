import prisma from "@/lib/db";
import { GET as getMatches } from "@/app/api/v1/problems/[id]/matches/route";
import { POST as runMatches } from "@/app/api/v1/problems/[id]/matches/run/route";
import { signAccessToken } from "@/lib/auth/tokens";
import { NextRequest } from "next/server";

describe("Phase 4 Matches API & Privacy Integration", () => {
  it("blocks non-owner non-admin from viewing or running matches", async () => {
    const prob = await prisma.problem.findFirst();
    const otherUser = await prisma.user.findFirst({
      where: { id: { not: prob!.submitterId }, role: "citizen" },
    });
    if (!prob || !otherUser) return;

    const token = await signAccessToken({
      sub: otherUser.id,
      email: otherUser.email,
      role: otherUser.role,
      status: otherUser.status,
    });
    const req = new NextRequest(`http://localhost:3000/api/v1/problems/${prob.id}/matches`, {
      headers: { cookie: `nexus_access=${token}` },
    });
    const res = await getMatches(req, { params: Promise.resolve({ id: prob.id }) });
    expect(res.status).toBe(403);

    const reqPost = new NextRequest(`http://localhost:3000/api/v1/problems/${prob.id}/matches/run`, {
      method: "POST",
      headers: {
        cookie: `nexus_access=${token}; nexus_csrf=test-csrf`,
        "x-csrf-token": "test-csrf",
      },
      body: JSON.stringify({ k: 5 }),
    });
    const resPost = await runMatches(reqPost, { params: Promise.resolve({ id: prob.id }) });
    expect(resPost.status).toBe(403);
  });

  it("never exposes evidence for non-discoverable profiles on read", async () => {
    const prob = await prisma.problem.findFirst();
    const rp = await prisma.researcherProfile.findFirst();
    const admin = await prisma.user.findFirst({ where: { role: "admin" } });
    if (!prob || !rp || !admin) return;

    const prevDisc = rp.discoverable;
    await prisma.researcherProfile.update({ where: { id: rp.id }, data: { discoverable: false } });
    await prisma.match.upsert({
      where: {
        problemId_profileId_profileType: {
          problemId: prob.id,
          profileId: rp.id,
          profileType: "researcher",
        },
      },
      update: { status: "suggested", evidence: [{ id: "E1", text_snippet: "Secret bio" }] },
      create: {
        problemId: prob.id,
        profileId: rp.id,
        profileType: "researcher",
        score: 0.75,
        evidence: [{ id: "E1", text_snippet: "Secret bio" }],
      },
    });

    const token = await signAccessToken({ sub: admin.id, email: admin.email, role: admin.role, status: admin.status });
    const req = new NextRequest(`http://localhost:3000/api/v1/problems/${prob.id}/matches`, {
      headers: { cookie: `nexus_access=${token}` },
    });
    const res = await getMatches(req, { params: Promise.resolve({ id: prob.id }) });
    const body = await res.json();
    const leaked = (body.data?.items ?? []).find((x: { profileId: string }) => x.profileId === rp.id);
    expect(leaked).toBeUndefined();

    // Restore
    await prisma.researcherProfile.update({ where: { id: rp.id }, data: { discoverable: prevDisc } });
    await prisma.match.delete({
      where: {
        problemId_profileId_profileType: {
          problemId: prob.id,
          profileId: rp.id,
          profileType: "researcher",
        },
      },
    });
  });
});
