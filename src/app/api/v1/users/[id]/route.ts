import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const UpdateUserAdminSchema = z
  .object({
    role: z.enum(["citizen", "researcher", "expert", "admin"]).optional(),
    status: z.enum(["active", "suspended", "pending_verification"]).optional(),
  })
  .strict();

export const PATCH = withApiHandler(
  async (request: NextRequest, ctx, routeParams) => {
    const admin = requireRole(ctx.session, ["admin"]);
    const { id } = await routeParams!.params;

    const body = await request.json();
    const parsed = UpdateUserAdminSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid user update", 400, ctx.requestId, parsed.error.flatten());
    }

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) return apiError("NOT_FOUND", "User not found", 404, ctx.requestId);

    const updated = await prisma.user.update({
      where: { id },
      data: parsed.data,
      select: { id: true, email: true, fullName: true, role: true, status: true },
    });

    await prisma.auditLog.create({
      data: {
        actorId: admin.sub,
        action: parsed.data.role ? "admin.user.role_change" : "admin.user.status_change",
        entityType: "User",
        entityId: id,
        meta: parsed.data,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      },
    });

    return apiSuccess(updated, ctx.requestId);
  },
  { requireCsrf: true }
);
