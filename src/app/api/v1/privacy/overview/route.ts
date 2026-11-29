import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { withApiHandler, apiSuccess, requireVerified } from "@/lib/api/handler";

export const runtime = "nodejs";

export const GET = withApiHandler(async (_request: NextRequest, ctx) => {
  const session = requireVerified(ctx.session);

  const [user, challenges, consents, exports] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.sub },
      select: { id: true, email: true, fullName: true, role: true, organisationId: true },
    }),
    prisma.problem.findMany({
      where: { submitterId: session.sub, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 30,
      select: {
        id: true,
        title: true,
        status: true,
        visibility: true,
        organisationId: true,
        updatedAt: true,
        collaborators: {
          where: { status: { not: "revoked" } },
          select: {
            id: true,
            invitedEmail: true,
            permissionLevel: true,
            status: true,
          },
        },
        _count: { select: { submissionAssets: true } },
      },
    }),
    prisma.consentRecord.findMany({
      where: { userId: session.sub },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.dataExportRequest.findMany({
      where: { userId: session.sub },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);

  return apiSuccess({ user, challenges, consents, exports }, ctx.requestId);
});
