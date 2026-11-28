import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { clearAuthCookies } from "@/lib/auth/session";
import { usersRepository } from "@/lib/repositories/users.repository";
import { withApiHandler, apiSuccess, apiError, requireRole } from "@/lib/api/handler";
import prisma from "@/lib/db";

export const runtime = "nodejs";

const DeleteAccountSchema = z
  .object({
    confirmation: z.literal("DELETE MY ACCOUNT"),
  })
  .strict();

export const DELETE = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = DeleteAccountSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(
        "VALIDATION_ERROR",
        'Please type "DELETE MY ACCOUNT" to confirm.',
        400,
        ctx.requestId
      );
    }

    await usersRepository.softDeleteAndAnonymize(session.sub);
    await prisma.auditLog.create({
      data: {
        actorId: session.sub,
        action: "auth.account_deleted",
        entityType: "User",
        entityId: session.sub,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      },
    });

    const response = apiSuccess({ deleted: true }, ctx.requestId);
    clearAuthCookies(response as NextResponse);
    return response;
  },
  { requireCsrf: true }
);
