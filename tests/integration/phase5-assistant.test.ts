import prisma from "@/lib/db";
import { GET as getMemory, DELETE as deleteMemory } from "@/app/api/v1/assistant/memory/route";
import { signAccessToken } from "@/lib/auth/tokens";
import { NextRequest } from "next/server";

describe("Phase 5 Assistant Memory & Isolation Integration", () => {
  it("isolates agent_memory strictly per user", async () => {
    const users = await prisma.user.findMany({ take: 2 });
    if (users.length < 2) return;
    const [u1, u2] = users;

    const mem = await prisma.agentMemory.create({
      data: {
        userId: u1.id,
        key: "region_preference",
        value: "Prefer partners in India",
        scope: "user",
        source: "user_stated",
      },
    });

    const tok2 = await signAccessToken({ sub: u2.id, email: u2.email, role: u2.role, status: u2.status });
    const req2 = new NextRequest("http://localhost:3000/api/v1/assistant/memory", {
      headers: { cookie: `nexus_access=${tok2}` },
    });
    const res2 = await getMemory(req2);
    const body2 = await res2.json();
    expect((body2.data?.memories ?? []).some((m: { id: string }) => m.id === mem.id)).toBe(false);

    // User 1 can see and delete their own memory
    const tok1 = await signAccessToken({ sub: u1.id, email: u1.email, role: u1.role, status: u1.status });
    const reqDel = new NextRequest("http://localhost:3000/api/v1/assistant/memory", {
      method: "DELETE",
      headers: {
        cookie: `nexus_access=${tok1}; nexus_csrf=test-csrf`,
        "x-csrf-token": "test-csrf",
      },
    });
    const resDel = await deleteMemory(reqDel);
    expect(resDel.status).toBe(200);
  });
});
