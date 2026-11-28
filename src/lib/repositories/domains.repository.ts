import prisma from "@/lib/db";

export const domainsRepository = {
  async list(limit = 50, cursor?: string) {
    const [items, total] = await Promise.all([
      prisma.domain.findMany({
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: { name: "asc" },
        include: {
          _count: { select: { problems: { where: { visibility: "public" } } } },
        },
      }),
      prisma.domain.count(),
    ]);

    const hasMore = items.length > limit;
    const data = hasMore ? items.slice(0, -1) : items;
    const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : undefined;
    return { data, nextCursor, hasMore, total };
  },

  async findBySlug(slug: string) {
    return prisma.domain.findUnique({
      where: { slug },
      include: {
        problems: {
          where: { visibility: "public" },
          orderBy: { createdAt: "desc" },
          take: 20,
          include: {
            submitter: { select: { id: true, fullName: true } },
            sdgs: { include: { sdg: true } },
          },
        },
        _count: { select: { problems: { where: { visibility: "public" } } } },
      },
    });
  },

  async getPlatformStats() {
    const [problems, researchers, experts, institutions, domains, publications] =
      await Promise.all([
        prisma.problem.count({ where: { visibility: "public" } }),
        prisma.researcherProfile.count(),
        prisma.expertProfile.count(),
        prisma.institution.count(),
        prisma.domain.count(),
        prisma.publication.count(),
      ]);

    return { problems, researchers, experts, institutions, domains, publications };
  },
};
