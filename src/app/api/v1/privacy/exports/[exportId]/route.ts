import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiError, requireVerified } from "@/lib/api/handler";
import { getStorageProvider } from "@/lib/submissions/storage";
import { recordAuditEvent } from "@/lib/privacy/audit";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx, routeParams) => {
  const session = requireVerified(ctx.session);
  const { exportId } = await routeParams!.params;

  const exp = await prisma.dataExportRequest.findUnique({ where: { id: exportId } });
  if (!exp) return apiError("NOT_FOUND", "Export not found", 404, ctx.requestId);
  if (exp.userId !== session.sub && session.role !== "admin") {
    return apiError("FORBIDDEN", "You do not have access to this export", 403, ctx.requestId);
  }
  if (exp.expiresAt && exp.expiresAt.getTime() < Date.now()) {
    return apiError("EXPORT_EXPIRED", "This export link has expired. Please generate a new export.", 410, ctx.requestId);
  }
  if (!exp.storageKey) {
    return apiError("NOT_FOUND", "Export file missing", 404, ctx.requestId);
  }

  const buf = await getStorageProvider().getObject(exp.storageKey);
  await prisma.dataExportRequest.update({
    where: { id: exportId },
    data: { downloadedAt: new Date() },
  });
  await recordAuditEvent({
    actorId: session.sub,
    action: "data_export_downloaded",
    entityType: "data_export",
    entityId: exportId,
  });

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="nexus-export-${exportId.slice(0, 8)}.json"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});
