import { NextRequest } from "next/server";
import { z } from "zod";
import prisma from "@/lib/db";
import { withApiHandler, apiError, apiSuccess, requireRole } from "@/lib/api/handler";

export const runtime = "nodejs";

const AddShortlistItemSchema = z
  .object({
    problemId: z.string().uuid(),
    profileId: z.string().uuid(),
    profileType: z.enum(["researcher", "expert"]),
    note: z.string().max(500).optional(),
  })
  .strict();

export const POST = withApiHandler(
  async (request: NextRequest, ctx) => {
    const session = requireRole(ctx.session, ["citizen", "researcher", "expert", "admin"]);
    const body = await request.json();
    const parsed = AddShortlistItemSchema.safeParse(body);
    if (!parsed.success) {
      return apiError("VALIDATION_ERROR", "Invalid shortlist item", 400, ctx.requestId, parsed.error.flatten());
    }

    const { problemId, profileId, profileType, note } = parsed.data;
    let shortlist = await prisma.shortlist.findFirst({
      where: { problemId, createdBy: session.sub },
    });
    if (!shortlist) {
      shortlist = await prisma.shortlist.create({
        data: { problemId, createdBy: session.sub, name: "Default Shortlist" },
      });
    }

    const item = await prisma.shortlistItem.create({
      data: { shortlistId: shortlist.id, profileId, profileType, note },
    });
    return apiSuccess(item, ctx.requestId, 201);
  },
  { requireCsrf: true }
);
