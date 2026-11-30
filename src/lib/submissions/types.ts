export type InputMethod = "text" | "image" | "document" | "voice";

export type SubmissionProcessingStatus =
  | "draft"
  | "uploading"
  | "uploaded"
  | "queued"
  | "processing"
  | "awaiting_user_review"
  | "ready_for_analysis"
  | "completed"
  | "failed"
  | "cancelled";

export const VALID_STATUS_TRANSITIONS: Record<SubmissionProcessingStatus, ReadonlySet<SubmissionProcessingStatus>> = {
  draft: new Set(["draft", "uploading", "uploaded", "queued", "ready_for_analysis", "completed", "cancelled"]),
  uploading: new Set(["uploaded", "failed", "cancelled"]),
  uploaded: new Set(["queued", "processing", "awaiting_user_review", "ready_for_analysis", "failed", "cancelled"]),
  queued: new Set(["processing", "failed", "cancelled"]),
  processing: new Set(["awaiting_user_review", "ready_for_analysis", "failed", "cancelled"]),
  awaiting_user_review: new Set(["ready_for_analysis", "processing", "completed", "cancelled"]),
  ready_for_analysis: new Set(["completed", "processing", "failed", "cancelled"]),
  completed: new Set(["completed"]),
  failed: new Set(["queued", "processing", "uploading", "draft", "cancelled"]),
  cancelled: new Set(["draft"]),
};

export function isValidSubmissionTransition(
  from: SubmissionProcessingStatus,
  to: SubmissionProcessingStatus
): boolean {
  return VALID_STATUS_TRANSITIONS[from]?.has(to) ?? false;
}

export function getMaxUploadBytes(): number {
  const raw = Number(process.env.SUBMISSION_MAX_FILE_BYTES || 15 * 1024 * 1024);
  return Number.isFinite(raw) && raw > 0 ? raw : 15 * 1024 * 1024;
}

export function getDocumentLimits() {
  const maxDocuments = Math.max(1, Number(process.env.SUBMISSION_MAX_DOCUMENTS || 5));
  const maxFileBytes = getMaxUploadBytes();
  const maxTotalBytes = Math.max(
    maxFileBytes,
    Number(process.env.SUBMISSION_MAX_TOTAL_DOC_BYTES || 50 * 1024 * 1024)
  );
  const maxTotalPages = Math.max(1, Number(process.env.SUBMISSION_MAX_TOTAL_PAGES || 60));
  const maxExtractedChars = Math.max(1000, Number(process.env.SUBMISSION_MAX_EXTRACTED_CHARS || 120_000));
  return { maxDocuments, maxFileBytes, maxTotalBytes, maxTotalPages, maxExtractedChars };
}

export function getAudioLimits() {
  const maxAudioSeconds = Math.max(15, Number(process.env.SUBMISSION_MAX_AUDIO_SECONDS || 180));
  const maxAudioAttachments = Math.max(1, Number(process.env.SUBMISSION_MAX_AUDIO_ATTACHMENTS || 3));
  const maxFileBytes = getMaxUploadBytes();
  return { maxAudioSeconds, maxAudioAttachments, maxFileBytes };
}

export function sanitizeFilename(rawName: string): string {
  const lastSlash = Math.max((rawName || "").lastIndexOf("/"), (rawName || "").lastIndexOf("\\"));
  const rawBase = lastSlash >= 0 ? rawName.slice(lastSlash + 1) : rawName;
  const base = (rawBase || "upload.bin").replace(/[\x00-\x1f<>:"/\\|?*]+/g, "_");
  const cleaned = base.replace(/\.{2,}/g, ".").trim();
  return (cleaned || "upload.bin").slice(0, 180);
}

type FileSpec = {
  mime: string;
  ext: string;
  category: Exclude<InputMethod, "text">;
  verifySignature: (buf: Buffer) => boolean;
};

function hasPrefix(buf: Buffer, bytes: number[]): boolean {
  if (buf.length < bytes.length) return false;
  return bytes.every((b, idx) => buf[idx] === b);
}

function isLikelyPlainText(buf: Buffer): boolean {
  if (buf.length === 0) return false;
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i];
    if (b === 0) return false; // binary NUL byte
  }
  return true;
}

export const ALLOWED_ASSET_SPECS: readonly FileSpec[] = [
  // Images (handwritten/photographed content)
  {
    mime: "image/png",
    ext: "png",
    category: "image",
    verifySignature: (b) => hasPrefix(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  {
    mime: "image/jpeg",
    ext: "jpg",
    category: "image",
    verifySignature: (b) => hasPrefix(b, [0xff, 0xd8, 0xff]),
  },
  {
    mime: "image/webp",
    ext: "webp",
    category: "image",
    verifySignature: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString("ascii") === "RIFF" &&
      b.subarray(8, 12).toString("ascii") === "WEBP",
  },
  // Documents (PDF, DOCX, PPTX, XLSX, TXT, MD)
  {
    mime: "application/pdf",
    ext: "pdf",
    category: "document",
    verifySignature: (b) => b.length >= 5 && b.subarray(0, 5).toString("ascii") === "%PDF-",
  },
  {
    mime: "text/plain",
    ext: "txt",
    category: "document",
    verifySignature: isLikelyPlainText,
  },
  {
    mime: "text/markdown",
    ext: "md",
    category: "document",
    verifySignature: isLikelyPlainText,
  },
  {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ext: "docx",
    category: "document",
    verifySignature: (b) => hasPrefix(b, [0x50, 0x4b, 0x03, 0x04]) && b.includes(Buffer.from("word/")),
  },
  {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ext: "pptx",
    category: "document",
    verifySignature: (b) => hasPrefix(b, [0x50, 0x4b, 0x03, 0x04]) && b.includes(Buffer.from("ppt/")),
  },
  {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ext: "xlsx",
    category: "document",
    verifySignature: (b) => hasPrefix(b, [0x50, 0x4b, 0x03, 0x04]) && b.includes(Buffer.from("xl/")),
  },
  // Voice recordings
  {
    mime: "audio/wav",
    ext: "wav",
    category: "voice",
    verifySignature: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString("ascii") === "RIFF" &&
      b.subarray(8, 12).toString("ascii") === "WAVE",
  },
  {
    mime: "audio/mpeg",
    ext: "mp3",
    category: "voice",
    verifySignature: (b) => hasPrefix(b, [0x49, 0x44, 0x33]) || (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
  },
  {
    mime: "audio/ogg",
    ext: "ogg",
    category: "voice",
    verifySignature: (b) => b.length >= 4 && b.subarray(0, 4).toString("ascii") === "OggS",
  },
  {
    mime: "audio/webm",
    ext: "webm",
    category: "voice",
    verifySignature: (b) => hasPrefix(b, [0x1a, 0x45, 0xdf, 0xa3]),
  },
  {
    mime: "audio/mp4",
    ext: "m4a",
    category: "voice",
    verifySignature: (b) => b.length >= 8 && b.subarray(4, 8).toString("ascii") === "ftyp",
  },
  {
    mime: "audio/flac",
    ext: "flac",
    category: "voice",
    verifySignature: (b) => b.length >= 4 && b.subarray(0, 4).toString("ascii") === "fLaC",
  },
  {
    mime: "audio/aac",
    ext: "aac",
    category: "voice",
    verifySignature: (b) => b.length >= 2 && b[0] === 0xff && (b[1] & 0xf0) === 0xf0,
  },
  {
    mime: "audio/aiff",
    ext: "aiff",
    category: "voice",
    verifySignature: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString("ascii") === "FORM" &&
      (b.subarray(8, 12).toString("ascii") === "AIFF" || b.subarray(8, 12).toString("ascii") === "AIFC"),
  },
];

export type FileValidationResult =
  | { ok: true; mime: string; ext: string; category: Exclude<InputMethod, "text">; sanitizedName: string }
  | { ok: false; code: "INVALID_FILE_TYPE" | "FILE_TOO_LARGE" | "EMPTY_FILE" | "SIGNATURE_MISMATCH"; message: string };

export function validateUploadedFile(
  buffer: Buffer,
  declaredMime: string,
  originalFilename: string,
  requestedCategory?: Exclude<InputMethod, "text">
): FileValidationResult {
  if (buffer.length === 0) {
    return { ok: false, code: "EMPTY_FILE", message: "Uploaded file is empty." };
  }
  const maxBytes = getMaxUploadBytes();
  if (buffer.length > maxBytes) {
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      message: `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
    };
  }

  const cleanName = sanitizeFilename(originalFilename);
  let normMime = declaredMime.split(";")[0].trim().toLowerCase();
  if (normMime === "audio/x-wav" || normMime === "audio/wave") normMime = "audio/wav";
  if (normMime === "audio/mp3") normMime = "audio/mpeg";
  if (normMime === "audio/x-m4a") normMime = "audio/mp4";
  if (normMime === "audio/x-flac") normMime = "audio/flac";
  if (normMime === "audio/x-aiff") normMime = "audio/aiff";
  if (normMime === "video/webm" && requestedCategory === "voice") normMime = "audio/webm";
  const dotIdx = cleanName.lastIndexOf(".");
  const extFromName = dotIdx >= 0 ? cleanName.slice(dotIdx + 1).toLowerCase() : "";
  const normalizedExt = extFromName === "jpeg" ? "jpg" : extFromName;

  const spec =
    (normalizedExt === "md" &&
    (normMime === "text/markdown" || normMime === "text/plain" || normMime === "application/octet-stream" || normMime === "text/x-markdown")
      ? ALLOWED_ASSET_SPECS.find((s) => s.ext === "md")
      : undefined) ||
    ALLOWED_ASSET_SPECS.find(
      (s) => s.mime === normMime || (normMime === "application/octet-stream" && s.ext === normalizedExt)
    );
  if (!spec) {
    return {
      ok: false,
      code: "INVALID_FILE_TYPE",
      message: `Unsupported file type (${normMime || extFromName || "unknown"}). Allowed: PNG, JPEG, WEBP, PDF, DOCX, PPTX, XLSX, TXT, MD, WAV, MP3, OGG, WEBM, M4A.`,
    };
  }
  if (requestedCategory && spec.category !== requestedCategory) {
    return {
      ok: false,
      code: "INVALID_FILE_TYPE",
      message: `File type ${spec.mime} does not match input category "${requestedCategory}".`,
    };
  }
  if (!spec.verifySignature(buffer)) {
    return {
      ok: false,
      code: "SIGNATURE_MISMATCH",
      message: `File content signature does not match declared type ${spec.mime}.`,
    };
  }

  return {
    ok: true,
    mime: spec.mime,
    ext: spec.ext,
    category: spec.category,
    sanitizedName: cleanName,
  };
}
