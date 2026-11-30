import prisma from "@/lib/db";
import { Prisma, ProblemStatus, ProblemUrgency, Visibility } from "@prisma/client";

export type ProblemListFilters = {
  domainSlug?: string;
  subdomain?: string;
  status?: ProblemStatus;
  urgency?: ProblemUrgency;
  sdg?: number;
  search?: string;
  sort?: "newest" | "updated" | "urgency";
  submitterId?: string;
  includePrivate?: boolean;
  limit: number;
  cursor?: string;
};

export const problemsRepository = {
  async list(filters: ProblemListFilters) {
    const where: Prisma.ProblemWhereInput = {};

    if (!filters.includePrivate) {
      where.visibility = Visibility.public;
    }
    if (filters.submitterId) {
      where.submitterId = filters.submitterId;
    }
    if (filters.domainSlug) {
      where.domain = { slug: filters.domainSlug };
    }
    if (filters.subdomain) {
      where.subdomain = { contains: filters.subdomain, mode: "insensitive" };
    }
    if (filters.status) {
      where.status = filters.status;
    }
    if (filters.urgency) {
      where.urgency = filters.urgency;
    }
    if (filters.sdg) {
      where.sdgs = { some: { sdgNumber: filters.sdg } };
    }
    if (filters.search) {
      where.OR = [
        { title: { contains: filters.search, mode: "insensitive" } },
        { description: { contains: filters.search, mode: "insensitive" } },
        { subdomain: { contains: filters.search, mode: "insensitive" } },
        { geography: { contains: filters.search, mode: "insensitive" } },
      ];
    }

    const orderBy: Prisma.ProblemOrderByWithRelationInput[] =
      filters.sort === "updated"
        ? [{ updatedAt: "desc" }, { id: "asc" }]
        : filters.sort === "urgency"
        ? [{ urgency: "desc" }, { createdAt: "desc" }, { id: "asc" }]
        : [{ createdAt: "desc" }, { id: "asc" }];

    const [items, total] = await Promise.all([
      prisma.problem.findMany({
        where,
        take: filters.limit + 1,
        ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
        orderBy,
        include: {
          domain: { select: { id: true, slug: true, name: true, icon: true } },
          submitter: { select: { id: true, fullName: true, role: true } },
          sdgs: { include: { sdg: { select: { number: true, name: true } } } },
          _count: { select: { matches: true, teams: true } },
        },
      }),
      prisma.problem.count({ where }),
    ]);

    const hasMore = items.length > filters.limit;
    const data = hasMore ? items.slice(0, -1) : items;
    const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : undefined;

    return { data, nextCursor, hasMore, total };
  },

  async findById(id: string) {
    return prisma.problem.findUnique({
      where: { id },
      include: {
        domain: { select: { id: true, slug: true, name: true, icon: true } },
        submitter: { select: { id: true, fullName: true, role: true } },
        sdgs: { include: { sdg: { select: { number: true, name: true } } } },
        matches: {
          orderBy: { score: "desc" },
        },
        shortlists: {
          include: { items: true },
        },
        teams: {
          include: { members: true },
        },
      },
    });
  },

  async create(input: {
    submitterId: string;
    title: string;
    description: string;
    domainId?: string;
    subdomain?: string;
    geography?: string;
    urgency: ProblemUrgency;
    stakeholders: string[];
    status: ProblemStatus;
    visibility: Visibility;
    sdgNumbers?: number[];
    structured?: Prisma.InputJsonValue;
    attachments?: Prisma.InputJsonValue;
  }) {
    const { sdgNumbers = [], ...data } = input;
    return prisma.problem.create({
      data: {
        ...data,
        ...(sdgNumbers.length > 0
          ? {
              sdgs: {
                create: sdgNumbers.map((num) => ({ sdgNumber: num })),
              },
            }
          : {}),
      },
      include: {
        domain: { select: { id: true, slug: true, name: true, icon: true } },
        sdgs: { include: { sdg: { select: { number: true, name: true } } } },
      },
    });
  },

  async update(
    id: string,
    data: {
      title?: string;
      description?: string;
      domainId?: string | null;
      subdomain?: string | null;
      geography?: string | null;
      urgency?: ProblemUrgency;
      stakeholders?: string[];
      status?: ProblemStatus;
      visibility?: Visibility;
      sdgNumbers?: number[];
      structured?: Prisma.InputJsonValue;
      userConfirmedText?: string;
    }
  ) {
    const { sdgNumbers, ...rest } = data;
    return prisma.$transaction(async (tx) => {
      if (sdgNumbers !== undefined) {
        await tx.problemSdg.deleteMany({ where: { problemId: id } });
        if (sdgNumbers.length > 0) {
          await tx.problemSdg.createMany({
            data: sdgNumbers.map((sdgNumber) => ({ problemId: id, sdgNumber })),
          });
        }
      }
      return tx.problem.update({
        where: { id },
        data: rest,
        include: {
          domain: { select: { id: true, slug: true, name: true, icon: true } },
          sdgs: { include: { sdg: { select: { number: true, name: true } } } },
        },
      });
    });
  },

  async delete(id: string) {
    return prisma.problem.delete({ where: { id } });
  },
};
