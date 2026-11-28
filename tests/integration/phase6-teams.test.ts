import prisma from "@/lib/db";
import { GET as getTeamRuns, POST as postTeamRun } from "@/app/api/v1/problems/[id]/team-runs/route";
import { signAccessToken } from "@/lib/auth/tokens";
import { NextRequest } from "next/server";

describe("Phase 6 Multi-Agent Team Runs Auth Integration", () => {
  it("blocks non-owner non-admin from viewing or starting team runs", async () => {
    const prob = await prisma.problem.findFirst();
    const otherUser = await prisma.user.findFirst({
      where: { id: { not: prob!.submitterId }, role: "citizen" },
    });
    if (!prob || !otherUser) return;

    const tok = await signAccessToken({
      sub: otherUser.id,
      email: otherUser.email,
      role: otherUser.role,
      status: otherUser.status,
    });
    const reqGet = new NextRequest(`http://localhost:3000/api/v1/problems/${prob.id}/team-runs`, {
      headers: { cookie: `nexus_access=${tok}` },
    });
    const resGet = await getTeamRuns(reqGet, { params: Promise.resolve({ id: prob.id }) });
    expect(resGet.status).toBe(403);

    const reqPost = new NextRequest(`http://localhost:3000/api/v1/problems/${prob.id}/team-runs`, {
      method: "POST",
      headers: {
        cookie: `nexus_access=${tok}; nexus_csrf=test-csrf`,
        "x-csrf-token": "test-csrf",
      },
      body: JSON.stringify({ strategy: "greedy_repair" }),
    });
    const resPost = await postTeamRun(reqPost, { params: Promise.resolve({ id: prob.id }) });
    expect(resPost.status).toBe(403);
  });
});
