import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { signAccessToken } from "@/lib/auth/tokens";
import { LocalStorageProvider } from "@/lib/submissions/storage";
import { isValidSubmissionTransition, sanitizeFilename, validateUploadedFile } from "@/lib/submissions/types";
import { POST as createSubmission } from "@/app/api/v1/submissions/route";
import { GET as getSubmission, PATCH as patchSubmission } from "@/app/api/v1/submissions/[id]/route";
import { GET as listAssets, POST as uploadAsset } from "@/app/api/v1/submissions/[id]/assets/route";
import { GET as getAsset, DELETE as deleteAsset } from "@/app/api/v1/submissions/[id]/assets/[assetId]/route";

describe("Phase 1 Multimodal Submission Foundation", () => {
  it("validates MIME types, magic signatures, filenames, and state transitions", () => {
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const pdfBuf = Buffer.from("%PDF-1.7\n%sample");
    const wavBuf = Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ");

    expect(validateUploadedFile(pngBuf, "image/png", "notes.png", "image").ok).toBe(true);
    expect(validateUploadedFile(pdfBuf, "application/pdf", "report.pdf", "document").ok).toBe(true);
    expect(validateUploadedFile(wavBuf, "audio/wav", "voice.wav", "voice").ok).toBe(true);

    const mismatch = validateUploadedFile(pngBuf, "application/pdf", "fake.pdf");
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.code).toBe("SIGNATURE_MISMATCH");

    const badType = validateUploadedFile(Buffer.from("MZ\x90\x00"), "application/x-msdownload", "evil.exe");
    expect(badType.ok).toBe(false);

    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(isValidSubmissionTransition("draft", "uploaded")).toBe(true);
    expect(isValidSubmissionTransition("completed", "draft")).toBe(false);
  });

  it("enforces path-traversal protection in LocalStorageProvider", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "nexus-storage-test-"));
    const storage = new LocalStorageProvider(tmpRoot);
    await expect(storage.putObject("../escape.txt", Buffer.from("bad"))).rejects.toThrow();

    await storage.putObject("sub-1/file-1.txt", Buffer.from("hello"));
    expect(await storage.exists("sub-1/file-1.txt")).toBe(true);
    expect((await storage.getObject("sub-1/file-1.txt")).toString()).toBe("hello");
    await storage.deleteObject("sub-1/file-1.txt");
    expect(await storage.exists("sub-1/file-1.txt")).toBe(false);
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it("enforces auth, ownership, deduplication, download headers, and deletion on submission APIs", async () => {
    const ts = Date.now();
    const owner = await prisma.user.create({
      data: {
        email: `phase1.owner.${ts}@example.com`,
        fullName: "Phase 1 Owner",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });
    const otherUser = await prisma.user.create({
      data: {
        email: `phase1.other.${ts}@example.com`,
        fullName: "Phase 1 Other",
        role: "citizen",
        status: "active",
        emailVerifiedAt: new Date(),
      },
    });

    const ownerToken = await signAccessToken({ sub: owner.id, email: owner.email, role: "citizen", status: "active" });
    const otherToken = await signAccessToken({ sub: otherUser.id, email: otherUser.email, role: "citizen", status: "active" });
    const csrf = "phase1-csrf-token";

    // 1. Unauthenticated rejected
    const unauthReq = new NextRequest("http://localhost:3000/api/v1/submissions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-csrf-token": csrf, cookie: `nexus_csrf=${csrf}` },
      body: JSON.stringify({ inputMethod: "document" }),
    });
    const unauthRes = await createSubmission(unauthReq);
    expect(unauthRes.status).toBe(401);

    // 2. Owner creates draft submission
    const createReq = new NextRequest("http://localhost:3000/api/v1/submissions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-csrf-token": csrf,
        cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
      },
      body: JSON.stringify({ inputMethod: "document", title: "Phase 1 Draft", originalText: "Initial challenge notes" }),
    });
    const createRes = await createSubmission(createReq);
    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();
    const subId = createdJson.data.id as string;

    // 3. Owner uploads valid PDF asset + duplicate deduplication
    const pdfBytes = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
    const makeUploadReq = () => {
      const fd = new FormData();
      fd.append("file", new File([pdfBytes], "brief.pdf", { type: "application/pdf" }));
      fd.append("inputCategory", "document");
      return new NextRequest(`http://localhost:3000/api/v1/submissions/${subId}/assets`, {
        method: "POST",
        headers: {
          "x-csrf-token": csrf,
          cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
        },
        body: fd,
      });
    };

    const up1 = await uploadAsset(makeUploadReq(), { params: Promise.resolve({ id: subId }) });
    expect(up1.status).toBe(201);
    const assetId = (await up1.json()).data.id as string;

    const up2 = await uploadAsset(makeUploadReq(), { params: Promise.resolve({ id: subId }) });
    expect(up2.status).toBe(200);
    expect((await up2.json()).data.deduplicated).toBe(true);

    // 4. Other user cannot view or list assets
    const otherListReq = new NextRequest(`http://localhost:3000/api/v1/submissions/${subId}/assets`, {
      method: "GET",
      headers: { cookie: `nexus_access=${otherToken}` },
    });
    const otherListRes = await listAssets(otherListReq, { params: Promise.resolve({ id: subId }) });
    expect(otherListRes.status).toBe(403);

    // 5. Invalid state transition rejected
    const badPatch = new NextRequest(`http://localhost:3000/api/v1/submissions/${subId}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        "x-csrf-token": csrf,
        cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
      },
      body: JSON.stringify({ processingStatus: "completed" }),
    });
    // uploaded -> completed is invalid directly without review/ready_for_analysis
    const badPatchRes = await patchSubmission(badPatch, { params: Promise.resolve({ id: subId }) });
    expect(badPatchRes.status).toBe(409);

    // 6. Owner downloads with nosniff + deletes asset
    const dlReq = new NextRequest(`http://localhost:3000/api/v1/submissions/${subId}/assets/${assetId}?download=1`, {
      method: "GET",
      headers: { cookie: `nexus_access=${ownerToken}` },
    });
    const dlRes = await getAsset(dlReq, { params: Promise.resolve({ id: subId, assetId }) });
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("X-Content-Type-Options")).toBe("nosniff");

    const delReq = new NextRequest(`http://localhost:3000/api/v1/submissions/${subId}/assets/${assetId}`, {
      method: "DELETE",
      headers: {
        "x-csrf-token": csrf,
        cookie: `nexus_access=${ownerToken}; nexus_csrf=${csrf}`,
      },
    });
    const delRes = await deleteAsset(delReq, { params: Promise.resolve({ id: subId, assetId }) });
    expect(delRes.status).toBe(200);

    const subGet = await getSubmission(
      new NextRequest(`http://localhost:3000/api/v1/submissions/${subId}`, {
        headers: { cookie: `nexus_access=${ownerToken}` },
      }),
      { params: Promise.resolve({ id: subId }) }
    );
    expect(subGet.status).toBe(200);

    await prisma.problem.delete({ where: { id: subId } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, otherUser.id] } } });
  });
});
