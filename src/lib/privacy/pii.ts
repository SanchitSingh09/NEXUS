/**
 * Lightweight local PII scanner for pre-publication user review.
 * Helps users spot emails, phone numbers, and ID-like sequences without altering original text.
 */

export type PiiFinding = {
  kind: "email" | "phone" | "id_number";
  preview: string;
  count: number;
};

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_RE = /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3,4}\)?[\s-]?)?\d{3,5}[\s-]?\d{4}\b/g;
const ID_RE = /\b(?:\d{3}-\d{2}-\d{4}|\d{4}[\s-]?\d{4}[\s-]?\d{4})\b/g;

function maskPreview(val: string): string {
  const s = val.trim();
  if (s.length <= 4) return "****";
  return `${s.slice(0, 2)}***${s.slice(-2)}`;
}

export function detectPotentialPii(text: string): PiiFinding[] {
  const findings: PiiFinding[] = [];
  const emails = text.match(EMAIL_RE) || [];
  if (emails.length > 0 && emails[0]) {
    findings.push({ kind: "email", preview: maskPreview(emails[0]), count: emails.length });
  }
  const ids = text.match(ID_RE) || [];
  if (ids.length > 0 && ids[0]) {
    findings.push({ kind: "id_number", preview: maskPreview(ids[0]), count: ids.length });
  }
  const phones = (text.match(PHONE_RE) || []).filter((p) => p.replace(/\D/g, "").length >= 10);
  if (phones.length > 0 && phones[0]) {
    findings.push({ kind: "phone", preview: maskPreview(phones[0]), count: phones.length });
  }
  return findings;
}
