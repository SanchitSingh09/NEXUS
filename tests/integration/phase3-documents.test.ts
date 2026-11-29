import { getDocumentLimits, validateUploadedFile } from "@/lib/submissions/types";

describe("Phase 3 Document Validation & Limits", () => {
  it("exposes centralized document limits", () => {
    const limits = getDocumentLimits();
    expect(limits.maxDocuments).toBeGreaterThanOrEqual(1);
    expect(limits.maxFileBytes).toBeGreaterThanOrEqual(1024 * 1024);
    expect(limits.maxTotalBytes).toBeGreaterThanOrEqual(limits.maxFileBytes);
    expect(limits.maxTotalPages).toBeGreaterThanOrEqual(10);
  });

  it("accepts valid PDF, TXT, MD, DOCX, PPTX, and XLSX signatures", () => {
    const pdfRes = validateUploadedFile(Buffer.from("%PDF-1.7\nhello"), "application/pdf", "report.pdf", "document");
    expect(pdfRes.ok).toBe(true);

    const txtRes = validateUploadedFile(Buffer.from("Societal challenge notes"), "text/plain", "notes.txt", "document");
    expect(txtRes.ok).toBe(true);

    const mdRes = validateUploadedFile(Buffer.from("# Challenge\nDetails"), "text/plain", "notes.md", "document");
    expect(mdRes.ok).toBe(true);
    if (mdRes.ok) expect(mdRes.ext).toBe("md");

    const docxBuf = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("word/document.xml")]);
    expect(
      validateUploadedFile(
        docxBuf,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "brief.docx",
        "document"
      ).ok
    ).toBe(true);

    const pptxBuf = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("ppt/presentation.xml")]);
    expect(
      validateUploadedFile(
        pptxBuf,
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "slides.pptx",
        "document"
      ).ok
    ).toBe(true);

    const xlsxBuf = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("xl/workbook.xml")]);
    expect(
      validateUploadedFile(
        xlsxBuf,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "survey.xlsx",
        "document"
      ).ok
    ).toBe(true);
  });

  it("rejects disguised executables, mismatched signatures, and unsupported extensions", () => {
    const fakePdf = validateUploadedFile(Buffer.from("MZ\x90\x00executable"), "application/pdf", "malware.pdf", "document");
    expect(fakePdf.ok).toBe(false);

    const fakeDocx = validateUploadedFile(
      Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("not_office_content")]),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "fake.docx",
      "document"
    );
    expect(fakeDocx.ok).toBe(false);

    const legacyDoc = validateUploadedFile(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), "application/msword", "old.doc", "document");
    expect(legacyDoc.ok).toBe(false);
  });
});
