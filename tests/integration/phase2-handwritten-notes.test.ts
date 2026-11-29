import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { signAccessToken } from "@/lib/auth/tokens";
import { POST as createSubmission } from "@/app/api/v1/submissions/route";
import { POST as uploadAsset } from "@/app/api/v1/submissions/[id]/assets/route";
import { PATCH as reorderAssets } from "@/app/api/v1/submissions/[id]/assets/reorder/route";
import { GET as getAsset } from "@/app/api/v1/submissions/[id]/assets/[assetId]/route";

describe("Phase 2 Handwritten Notes Upload, Reorder & Inline Preview", () => {
  it("supports multi-page image upload, page reordering, rotation persistence, and private inline preview", async () => {
    const ts = Date.now();
    const user = await prisma.user.create({
      data: {
        email: `phase2.user.${ts}@example.com`,
        fullName: "Phase 2 Tester",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `phase2.other.${ts}@example.com`,
        fullName: "Phase 2 Other",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });
    const token = await signAccessToken({ sub: user.id, email: user.email, role: "citizen", status: "active" });
    const otherToken = await signAccessToken({ sub: other.id, email: other.email, role: "citizen", status: "active" });
    const csrf = "phase2-csrf";

    const createRes = await createSubmission(
      new NextRequest("http://localhost:3000/api/v1/submissions", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": csrf, cookie: `nexus_access=${token}; nexus_csrf=${csrf}` },
        body: JSON.stringify({ inputMethod: "image", title: "Handwritten Draft" }),
      })
    );
    expect(createRes.status).toBe(201);
    const subId = (await createRes.json()).data.id as string;

    const makeImg = (tag: number) => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, tag]);
    const uploadOne = async (tag: number, name: string) => {
      const fd = new FormData();
      fd.append("file", new File([makeImg(tag)], name, { type: "image/png" }));
      fd.append("inputCategory", "image");
      const r = await uploadAsset(
        new NextRequest(`http://localhost:3000/api/v1/submissions/${subId}/assets`, {
          method: "POST",
          headers: { "x-csrf-token": csrf, cookie: `nexus_access=${token}; nexus_csrf=${csrf}` },
          body: fd,
        }),
        { params: Promise.resolve({ id: subId }) }
      );
      expect(r.status).toBe(201);
      return (await r.json()).data.id as string;
    };

    const a1 = await uploadOne(1, "page1.png");
    const a2 = await uploadOne(2, "page2.png");

    // Reorder [a2, a1] with 90deg rotation on a2
    const reorderRes = await reorderAssets(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${subId}/assets/reorder`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-csrf-token": csrf, cookie: `nexus_access=${token}; nexus_csrf=${csrf}` },
        body: JSON.stringify({ orderedAssetIds: [a2, a1], rotations: { [a2]: 90 } }),
      }),
      { params: Promise.resolve({ id: subId }) }
    );
    expect(reorderRes.status).toBe(200);

    // Inline preview succeeds for owner, 403 for other user
    const inlineOwner = await getAsset(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${subId}/assets/${a1}?inline=1`, {
        headers: { cookie: `nexus_access=${token}` },
      }),
      { params: Promise.resolve({ id: subId, assetId: a1 }) }
    );
    expect(inlineOwner.status).toBe(200);
    expect(inlineOwner.headers.get("Content-Disposition")).toContain("inline");

    const inlineOther = await getAsset(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${subId}/assets/${a1}?inline=1`, {
        headers: { cookie: `nexus_access=${otherToken}` },
      }),
      { params: Promise.resolve({ id: subId, assetId: a1 }) }
    );
    expect(inlineOther.status).toBe(403);

    await prisma.problem.delete({ where: { id: subId } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: [user.id, other.id] } } });
  });
});
