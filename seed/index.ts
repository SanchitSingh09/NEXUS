import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { hash } from "argon2";
import { domains } from "./data/domains";
import { sdgs } from "./data/sdgs";
import { institutions } from "./data/institutions";
import { skills } from "./data/skills";
import { users } from "./data/users";
import { researcherProfiles } from "./data/researcher-profiles";
import { expertProfiles } from "./data/expert-profiles";
import { publications } from "./data/publications";
import { projects } from "./data/projects";
import { problems } from "./data/problems";

const prisma = new PrismaClient();

async function resetDatabase() {
  console.log("Resetting database tables...");
  await prisma.feedbackEvent.deleteMany();
  await prisma.match.deleteMany();
  await prisma.shortlistItem.deleteMany();
  await prisma.shortlist.deleteMany();
  await prisma.teamMember.deleteMany();
  await prisma.team.deleteMany();
  await prisma.problemSdg.deleteMany();
  await prisma.problem.deleteMany();
  await prisma.publication.deleteMany();
  await prisma.project.deleteMany();
  await prisma.profileSkill.deleteMany();
  await prisma.researcherProfile.deleteMany();
  await prisma.expertProfile.deleteMany();
  await prisma.skill.deleteMany();
  await prisma.institution.deleteMany();
  await prisma.domain.deleteMany();
  await prisma.sdg.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.emailVerificationToken.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.aiRequest.deleteMany();
  await prisma.user.deleteMany();
  console.log("Database reset complete.");
}

async function main() {
  const isReset = process.argv.includes("--reset");
  if (isReset) {
    await resetDatabase();
  }

  const appEnv = process.env.APP_ENV || process.env.NODE_ENV || "development";
  const devPassword = process.env.DEV_SEED_PASSWORD || "DevPassword@2024!";
  const devPasswordHash =
    appEnv === "development" || appEnv === "test"
      ? await hash(devPassword, { type: 2, memoryCost: 65536, timeCost: 3, parallelism: 4 })
      : null;

  console.log(`Seeding NEXUS Match (env: ${appEnv})...`);

  // 1. Domains (upsert by natural key: slug)
  const domainMap = new Map<string, string>();
  for (const d of domains) {
    const saved = await prisma.domain.upsert({
      where: { slug: d.slug },
      update: { name: d.name, description: d.description, icon: d.icon },
      create: d,
    });
    domainMap.set(d.slug, saved.id);
  }

  // 2. SDGs (upsert by primary key: number)
  for (const s of sdgs) {
    await prisma.sdg.upsert({
      where: { number: s.number },
      update: { name: s.name },
      create: s,
    });
  }

  // 3. Institutions (lookup/upsert by natural key: name)
  const institutionMap = new Map<string, string>();
  for (const inst of institutions) {
    const existing = await prisma.institution.findFirst({ where: { name: inst.name } });
    const saved = existing
      ? await prisma.institution.update({ where: { id: existing.id }, data: inst })
      : await prisma.institution.create({ data: inst });
    institutionMap.set(inst.name, saved.id);
  }

  // 4. Skills (upsert by natural key: name)
  const skillMap = new Map<string, string>();
  for (const sk of skills) {
    const saved = await prisma.skill.upsert({
      where: { name: sk.name },
      update: { category: sk.category },
      create: sk,
    });
    skillMap.set(sk.name, saved.id);
  }

  // 5. Users (upsert by natural key: email)
  const userMap = new Map<string, string>();
  const now = new Date();
  for (const u of users) {
    const saved = await prisma.user.upsert({
      where: { email: u.email.toLowerCase() },
      update: {
        fullName: u.fullName,
        role: u.role,
        locale: u.locale ?? "en",
      },
      create: {
        email: u.email.toLowerCase(),
        fullName: u.fullName,
        role: u.role,
        status: "active",
        emailVerifiedAt: now,
        passwordHash: devPasswordHash,
        locale: u.locale ?? "en",
      },
    });
    userMap.set(u.email.toLowerCase(), saved.id);
  }

  // 6. Researcher Profiles + ProfileSkills
  const researcherProfileMap = new Map<string, string>();
  for (const rp of researcherProfiles) {
    const userId = userMap.get(rp.userEmail.toLowerCase());
    if (!userId) throw new Error(`Missing user for researcher: ${rp.userEmail}`);
    const institutionId = institutionMap.get(rp.institutionName) ?? null;

    const saved = await prisma.researcherProfile.upsert({
      where: { userId },
      update: {
        institutionId,
        title: rp.title,
        department: rp.department,
        bio: rp.bio,
        researchAreas: rp.researchAreas,
        hIndex: rp.hIndex ?? null,
        availability: rp.availability,
        weeklyHoursCapacity: rp.weeklyHoursCapacity,
        languages: rp.languages,
        orcid: rp.orcid ?? null,
        links: rp.links ?? undefined,
        discoverable: true,
      },
      create: {
        userId,
        institutionId,
        title: rp.title,
        department: rp.department,
        bio: rp.bio,
        researchAreas: rp.researchAreas,
        hIndex: rp.hIndex ?? null,
        availability: rp.availability,
        weeklyHoursCapacity: rp.weeklyHoursCapacity,
        languages: rp.languages,
        orcid: rp.orcid ?? null,
        links: rp.links ?? undefined,
        discoverable: true,
      },
    });
    researcherProfileMap.set(rp.userEmail.toLowerCase(), saved.id);

    for (const sk of rp.skills) {
      const skillId = skillMap.get(sk.name);
      if (!skillId) throw new Error(`Missing skill: ${sk.name}`);
      await prisma.profileSkill.upsert({
        where: {
          profileId_profileType_skillId: {
            profileId: saved.id,
            profileType: "researcher",
            skillId,
          },
        },
        update: { level: sk.level },
        create: {
          profileId: saved.id,
          profileType: "researcher",
          skillId,
          level: sk.level,
        },
      });
    }
  }

  // 7. Expert Profiles + ProfileSkills
  const expertProfileMap = new Map<string, string>();
  for (const ep of expertProfiles) {
    const userId = userMap.get(ep.userEmail.toLowerCase());
    if (!userId) throw new Error(`Missing user for expert: ${ep.userEmail}`);
    const institutionId = institutionMap.get(ep.institutionName) ?? null;

    const saved = await prisma.expertProfile.upsert({
      where: { userId },
      update: {
        institutionId,
        jobTitle: ep.jobTitle,
        yearsExperience: ep.yearsExperience,
        bio: ep.bio,
        industrySector: ep.industrySector,
        availability: ep.availability,
        weeklyHoursCapacity: ep.weeklyHoursCapacity,
        engagementTypes: ep.engagementTypes,
        languages: ep.languages,
        discoverable: true,
      },
      create: {
        userId,
        institutionId,
        jobTitle: ep.jobTitle,
        yearsExperience: ep.yearsExperience,
        bio: ep.bio,
        industrySector: ep.industrySector,
        availability: ep.availability,
        weeklyHoursCapacity: ep.weeklyHoursCapacity,
        engagementTypes: ep.engagementTypes,
        languages: ep.languages,
        discoverable: true,
      },
    });
    expertProfileMap.set(ep.userEmail.toLowerCase(), saved.id);

    for (const sk of ep.skills) {
      const skillId = skillMap.get(sk.name);
      if (!skillId) throw new Error(`Missing skill: ${sk.name}`);
      await prisma.profileSkill.upsert({
        where: {
          profileId_profileType_skillId: {
            profileId: saved.id,
            profileType: "expert",
            skillId,
          },
        },
        update: { level: sk.level },
        create: {
          profileId: saved.id,
          profileType: "expert",
          skillId,
          level: sk.level,
        },
      });
    }
  }

  // 8. Publications (idempotent by researcherProfileId + title)
  for (const pub of publications) {
    const researcherProfileId = researcherProfileMap.get(pub.researcherEmail.toLowerCase());
    if (!researcherProfileId) throw new Error(`Missing researcher profile for pub: ${pub.researcherEmail}`);

    const existing = await prisma.publication.findFirst({
      where: { researcherProfileId, title: pub.title },
    });
    if (!existing) {
      await prisma.publication.create({
        data: {
          researcherProfileId,
          title: pub.title,
          abstract: pub.abstract,
          year: pub.year,
          venue: pub.venue,
          url: pub.url,
          doi: pub.doi,
          keywords: pub.keywords,
        },
      });
    }
  }

  // 9. Projects (idempotent by ownerProfileId + title)
  for (const proj of projects) {
    const ownerProfileId =
      proj.ownerType === "researcher"
        ? researcherProfileMap.get(proj.ownerEmail.toLowerCase())
        : expertProfileMap.get(proj.ownerEmail.toLowerCase());
    if (!ownerProfileId) throw new Error(`Missing owner profile for project: ${proj.ownerEmail}`);

    const existing = await prisma.project.findFirst({
      where: { ownerProfileId, ownerType: proj.ownerType, title: proj.title },
    });
    if (!existing) {
      await prisma.project.create({
        data: {
          ownerProfileId,
          ownerType: proj.ownerType,
          title: proj.title,
          summary: proj.summary,
          outcome: proj.outcome,
          year: proj.year,
          domain: proj.domain,
          status: proj.status,
        },
      });
    }
  }

  // 10. Problems + ProblemSDGs (idempotent by submitterId + title)
  for (const prob of problems) {
    const submitterId = userMap.get(prob.submitterEmail.toLowerCase());
    if (!submitterId) throw new Error(`Missing submitter for problem: ${prob.submitterEmail}`);
    const domainId = domainMap.get(prob.domain) ?? null;

    let saved = await prisma.problem.findFirst({
      where: { submitterId, title: prob.title },
    });

    if (!saved) {
      saved = await prisma.problem.create({
        data: {
          submitterId,
          title: prob.title,
          description: prob.description,
          domainId,
          subdomain: prob.subdomain ?? null,
          geography: prob.geography,
          urgency: prob.urgency,
          stakeholders: prob.stakeholders,
          status: prob.status ?? "submitted",
          visibility: "public",
          evaluationSet: prob.evaluationSet ?? false,
        },
      });
    }

    for (const sdgNum of prob.sdgNumbers) {
      await prisma.problemSdg.upsert({
        where: {
          problemId_sdgNumber: {
            problemId: saved.id,
            sdgNumber: sdgNum,
          },
        },
        update: {},
        create: {
          problemId: saved.id,
          sdgNumber: sdgNum,
        },
      });
    }
  }

  // Summary counts
  const counts = {
    domains: await prisma.domain.count(),
    sdgs: await prisma.sdg.count(),
    institutions: await prisma.institution.count(),
    skills: await prisma.skill.count(),
    users: await prisma.user.count(),
    researchers: await prisma.researcherProfile.count(),
    experts: await prisma.expertProfile.count(),
    publications: await prisma.publication.count(),
    projects: await prisma.project.count(),
    problems: await prisma.problem.count(),
    evaluationProblems: await prisma.problem.count({ where: { evaluationSet: true } }),
  };

  console.log("Seed complete! Row counts:", counts);
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
