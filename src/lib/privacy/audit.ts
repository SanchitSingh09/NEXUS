import prisma from "@/lib/db";

const SENSITIVE_KEY_RE = /password|token|secret|apiKey|rawText|authorization|cookie/i;

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEY_RE.test(k)) continue;
    out[k] = v;
  }
  return out;
}

export async function recordAuditEvent(params: {
  actorId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  meta?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: params.actorId ?? null,
        action: params.action,
        entityType: params.entityType ?? null,
        entityId: params.entityId ?? null,
        meta: sanitizeMeta(params.meta) as object | undefined,
        ip: params.ip ?? null,
        userAgent: params.userAgent ? params.userAgent.slice(0, 200) : null,
      },
    });
  } catch {
    // Audit logging must not crash user flows if DB is temporarily busy
  }
}
