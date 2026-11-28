import crypto from "crypto";
import dns from "dns/promises";
import net from "net";
import { prisma } from "@/lib/db";

const dailyUsage = new Map<string, { date: string; count: number }>();

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function generateApiKey(): { rawKey: string; prefix: string; keyHash: string } {
  const prefix = `nxm_${crypto.randomBytes(4).toString("hex")}`;
  const secret = crypto.randomBytes(24).toString("hex");
  const rawKey = `${prefix}_${secret}`;
  return { rawKey, prefix, keyHash: hashApiKey(rawKey) };
}

export async function authenticatePublicApiKey(
  authHeader: string | null,
  requiredScope: string
): Promise<
  | { ok: true; keyId: string; isSandbox: boolean; remaining: number; limit: number }
  | { ok: false; status: number; code: string; message: string; retryAfter?: number }
> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "Missing Bearer API key" };
  }
  const rawKey = authHeader.slice(7).trim();
  const keyHash = hashApiKey(rawKey);
  const record = await prisma.apiKey.findUnique({ where: { keyHash } });
  if (!record || record.revokedAt) {
    return { ok: false, status: 401, code: "INVALID_API_KEY", message: "Invalid or revoked API key" };
  }
  if (record.expiresAt && record.expiresAt < new Date()) {
    return { ok: false, status: 401, code: "EXPIRED_API_KEY", message: "API key expired" };
  }
  if (!record.scopes.includes(requiredScope) && !record.scopes.includes("*")) {
    return { ok: false, status: 403, code: "INSUFFICIENT_SCOPE", message: `Missing scope: ${requiredScope}` };
  }

  const today = new Date().toISOString().slice(0, 10);
  const prev = dailyUsage.get(record.id);
  const currentCount = prev && prev.date === today ? prev.count : 0;
  if (currentCount >= record.dailyQuota) {
    return {
      ok: false,
      status: 429,
      code: "QUOTA_EXCEEDED",
      message: "Daily API key quota exceeded",
      retryAfter: 3600,
    };
  }
  dailyUsage.set(record.id, { date: today, count: currentCount + 1 });
  await prisma.apiKey.update({ where: { id: record.id }, data: { lastUsedAt: new Date() } }).catch(() => {});

  return {
    ok: true,
    keyId: record.id,
    isSandbox: record.isSandbox,
    remaining: Math.max(0, record.dailyQuota - (currentCount + 1)),
    limit: record.dailyQuota,
  };
}

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === "::1" || low.startsWith("fc") || low.startsWith("fd") || low.startsWith("fe80:")) return true;
  }
  return false;
}

export async function validateWebhookUrl(rawUrl: string): Promise<{ ok: boolean; reason?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "Invalid URL" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Webhook URL must use https://" };
  }
  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, reason: "Internal hostnames are blocked" };
  }
  if (net.isIP(host) && isPrivateIp(host)) {
    return { ok: false, reason: "Private IP addresses are blocked" };
  }
  try {
    const addrs = await dns.lookup(host, { all: true });
    for (const a of addrs) {
      if (isPrivateIp(a.address)) {
        return { ok: false, reason: "Resolved IP is in a private range" };
      }
    }
  } catch {
    return { ok: false, reason: "DNS resolution failed" };
  }
  return { ok: true };
}

export function signWebhookPayload(payloadJson: string, secret: string, timestampSec: number): string {
  const signed = `${timestampSec}.${payloadJson}`;
  return crypto.createHmac("sha256", secret).update(signed).digest("hex");
}

export function verifyWebhookSignature(
  payloadJson: string,
  secret: string,
  timestampSec: number,
  signatureHex: string,
  maxSkewSec = 300
): boolean {
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestampSec) > maxSkewSec) return false;
  const expected = signWebhookPayload(payloadJson, secret, timestampSec);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(signatureHex, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
