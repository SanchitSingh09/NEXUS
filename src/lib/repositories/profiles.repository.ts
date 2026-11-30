import prisma from "@/lib/db";
import { Availability, Prisma, ProfileType } from "@prisma/client";
import { classifyProvenanceTier, isSyntheticDoi } from "@/lib/research/profile-foundation";

export type ProfileListFilters = {
  search?: string;
  availability?: Availability;
  skill?: string;
  institutionId?: string;
  limit: number;
  cursor?: string;
};

async function attachSkills<T extends { id: string }>(
  profiles: T[],
  profileType: ProfileType
) {
  if (profiles.length === 0) return [];
  const ids = profiles.map((p) => p.id);
  const allSkills = await prisma.profileSkill.findMany({
    where: { profileId: { in: ids }, profileType },
    include: { skill: { select: { id: true, name: true, category: true } } },
    orderBy: { level: "desc" },
  });

  const byProfile = new Map<string, typeof allSkills>();
  for (const ps of allSkills) {
    const list = byProfile.get(ps.profileId) ?? [];
    list.push(ps);
    byProfile.set(ps.profileId, list);
  }

  return profiles.map((p) => ({
    ...p,
    skills: (byProfile.get(p.id) ?? []).map((ps) => ({
      id: ps.skill.id,
      name: ps.skill.name,
      category: ps.skill.category,
      level: ps.level,
    })),
  }));
}

export const profilesRepository = {
  async listResearchers(filters: ProfileListFilters) {
    const where: Prisma.ResearcherProfileWhereInput = {
      user: { deletedAt: null, status: "active" },
    };

    if (filters.availability) where.availability = filters.availability;
    if (filters.institutionId) where.institutionId = filters.institutionId;

    if (filters.skill) {
      const matchingSkills = await prisma.profileSkill.findMany({
        where: {
          profileType: "researcher",
          skill: { name: { contains: filters.skill, mode: "insensitive" } },
        },
        select: { profileId: true },
      });
      where.id = { in: matchingSkills.map((s) => s.profileId) };
    }

    if (filters.search) {
      where.OR = [
        { user: { fullName: { contains: filters.search, mode: "insensitive" } } },
        { department: { contains: filters.search, mode: "insensitive" } },
        { bio: { contains: filters.search, mode: "insensitive" } },
        { researchAreas: { hasSome: [filters.search] } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.researcherProfile.findMany({
        where,
        take: filters.limit + 1,
        ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
        orderBy: [{ hIndex: "desc" }, { id: "asc" }],
        include: {
          user: { select: { id: true, fullName: true, avatarUrl: true, email: true } },
          institution: { select: { id: true, name: true, type: true, country: true, city: true } },
          _count: { select: { publications: true } },
        },
      }),
      prisma.researcherProfile.count({ where }),
    ]);

    const hasMore = items.length > filters.limit;
    const sliced = hasMore ? items.slice(0, -1) : items;
    const attached = await attachSkills(sliced, "researcher");
    const data = attached.map((p) => ({
      ...p,
      provenanceTier: classifyProvenanceTier({
        email: p.user.email,
        orcid: p.orcid,
      }),
    }));
    const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : undefined;

    return { data, nextCursor, hasMore, total };
  },

  async getResearcherById(id: string) {
    const profile = await prisma.researcherProfile.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, fullName: true, avatarUrl: true, locale: true, email: true } },
        institution: true,
        publications: { orderBy: { year: "desc" } },
      },
    });
    if (!profile) return null;

    const [skills, projects] = await Promise.all([
      prisma.profileSkill.findMany({
        where: { profileId: id, profileType: "researcher" },
        include: { skill: true },
        orderBy: { level: "desc" },
      }),
      prisma.project.findMany({
        where: { ownerProfileId: id, ownerType: "researcher" },
        orderBy: { year: "desc" },
      }),
    ]);

    const isSeedDoi = profile.publications.some((pub) => isSyntheticDoi(pub.doi));
    const provenanceTier = classifyProvenanceTier({
      email: profile.user.email,
      orcid: profile.orcid,
      isSeedDoi,
    });

    return {
      ...profile,
      provenanceTier,
      skills: skills.map((s) => ({
        id: s.skill.id,
        name: s.skill.name,
        category: s.skill.category,
        level: s.level,
      })),
      projects,
    };
  },

  async listExperts(filters: ProfileListFilters) {
    const where: Prisma.ExpertProfileWhereInput = {
      user: { deletedAt: null, status: "active" },
    };

    if (filters.availability) where.availability = filters.availability;
    if (filters.institutionId) where.institutionId = filters.institutionId;

    if (filters.skill) {
      const matchingSkills = await prisma.profileSkill.findMany({
        where: {
          profileType: "expert",
          skill: { name: { contains: filters.skill, mode: "insensitive" } },
        },
        select: { profileId: true },
      });
      where.id = { in: matchingSkills.map((s) => s.profileId) };
    }

    if (filters.search) {
      where.OR = [
        { user: { fullName: { contains: filters.search, mode: "insensitive" } } },
        { jobTitle: { contains: filters.search, mode: "insensitive" } },
        { industrySector: { contains: filters.search, mode: "insensitive" } },
        { bio: { contains: filters.search, mode: "insensitive" } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.expertProfile.findMany({
        where,
        take: filters.limit + 1,
        ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
        orderBy: [{ yearsExperience: "desc" }, { id: "asc" }],
        include: {
          user: { select: { id: true, fullName: true, avatarUrl: true, email: true } },
          institution: { select: { id: true, name: true, type: true, country: true, city: true } },
        },
      }),
      prisma.expertProfile.count({ where }),
    ]);

    const hasMore = items.length > filters.limit;
    const sliced = hasMore ? items.slice(0, -1) : items;
    const attached = await attachSkills(sliced, "expert");
    const data = attached.map((e) => ({
      ...e,
      provenanceTier: classifyProvenanceTier({
        email: e.user.email,
      }),
    }));
    const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : undefined;

    return { data, nextCursor, hasMore, total };
  },

  async getExpertById(id: string) {
    const profile = await prisma.expertProfile.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, fullName: true, avatarUrl: true, locale: true, email: true } },
        institution: true,
      },
    });
    if (!profile) return null;

    const [skills, projects] = await Promise.all([
      prisma.profileSkill.findMany({
        where: { profileId: id, profileType: "expert" },
        include: { skill: true },
        orderBy: { level: "desc" },
      }),
      prisma.project.findMany({
        where: { ownerProfileId: id, ownerType: "expert" },
        orderBy: { year: "desc" },
      }),
    ]);

    const provenanceTier = classifyProvenanceTier({
      email: profile.user.email,
    });

    return {
      ...profile,
      provenanceTier,
      skills: skills.map((s) => ({
        id: s.skill.id,
        name: s.skill.name,
        category: s.skill.category,
        level: s.level,
      })),
      projects,
    };
  },
};
