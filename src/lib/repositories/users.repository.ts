import prisma from "@/lib/db";
import { UserRole, UserStatus } from "@prisma/client";

export const usersRepository = {
  async list(limit = 25, cursor?: string, role?: UserRole, status?: UserStatus) {
    const where = {
      deletedAt: null,
      ...(role ? { role } : {}),
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
          emailVerifiedAt: true,
          lastLoginAt: true,
          createdAt: true,
        },
      }),
      prisma.user.count({ where }),
    ]);

    const hasMore = items.length > limit;
    const data = hasMore ? items.slice(0, -1) : items;
    const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : undefined;

    return { data, nextCursor, hasMore, total };
  },

  async softDeleteAndAnonymize(userId: string) {
    return prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          email: `deleted-${userId}@anonymized.local`,
          fullName: "Deleted User",
          passwordHash: null,
          avatarUrl: null,
          status: "suspended",
          deletedAt: new Date(),
        },
      }),
      prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  },
};
