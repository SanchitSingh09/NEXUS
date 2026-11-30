import prisma from "@/lib/db";
import { classifyFreshness, FreshnessState } from "@/lib/research/profile-foundation";
import { assertProblemShortlistAccess } from "@/lib/research/shortlist-service";

export type ComparisonCandidate = {
  profileId: string;
  profileType: "researcher" | "expert";
  shortlistItemId?: string;
  evaluationStatus?: string;

  // Identity & Background
  displayName: string;
  title: string | null;
  institutionName: string | null;
  department: string | null;
  bio: string | null;
  avatarUrl: string | null;
  yearsExperience?: number | null;
  freshness: FreshnessState;
  orcid?: string | null;
  provenance: {
    isSynthetic: boolean;
    source: string;
    verifiedExternal: boolean;
  };

  // Match Relevance (Phase 2 Match record)
  match: {
    overallScore: number;
    fitLabel: string;
    weightsVersion?: string;
    components?: Record<string, number>;
    notEvaluated?: string[];
    evidenceCoverageTier?: string;
    coveredRequirements?: string[];
    complementaryToLead?: string[];
    rationaleSummary?: string;
    suggestedRole?: string;
  } | null;

  // Research Expertise & Skills
  primaryExpertise: string[];
  secondaryExpertise: string[];
  methods: string[];
  skills: string[];

  // Focused Publications
  publications: Array<{
    id: string;
    title: string;
    year: number;
    venue: string | null;
    doi: string | null;
    isSeedDoi: boolean;
    source: string | null;
  }>;
  totalPublicationsCount: number;

  // Practical Projects & Experience
  projects: Array<{
    id: string;
    title: string;
    summary: string;
    year: number;
    domain: string | null;
    verificationStatus: string;
    source: string | null;
  }>;
  totalProjectsCount: number;
  workHistory?: unknown[];

  // Collaboration Suitability
  availability: string;
  weeklyHoursCapacity: number;
  availabilityFreshness: FreshnessState;
  collaborationInterests: string[];
  engagementTypes: string[];

  // Private Evaluation Data
  notesCount: number;
  assessmentsCount: number;
  currentUserAssessment?: Record<string, unknown> | null;
};

export type ComparativeInsights = {
  strengths: Array<{
    candidateId: string;
    candidateName: string;
    highlight: string;
    details: string;
  }>;
  complementarity: Array<{
    pair: [string, string];
    pairNames: [string, string];
    synergy: string;
    overlappingSkills: string[];
    distinctCapabilities: {
      first: string[];
      second: string[];
    };
  }>;
  evaluationGaps: Array<{
    candidateId: string;
    candidateName: string;
    gaps: string[];
  }>;
  aiSynthesis?: {
    summary: string;
    generatedAt: string;
    cached: boolean;
  } | null;
};

export type ComparisonResult = {
  problemId: string;
  problemTitle: string;
  candidates: ComparisonCandidate[];
  sharedSkills: string[];
  insights: ComparativeInsights;
  generatedAt: string;
};

export async function getSideBySideComparison(
  problemId: string,
  profileIds: string[],
  userId: string,
  userRole: string
): Promise<ComparisonResult> {
  if (!profileIds || profileIds.length < 2) {
    throw new Error("MIN_TWO_CANDIDATES_REQUIRED");
  }
  if (profileIds.length > 4) {
    throw new Error("MAX_FOUR_CANDIDATES_ALLOWED");
  }

  const { problem } = await assertProblemShortlistAccess(problemId, userId, userRole, "view");

  // Load shortlist items for these profileIds
  const shortlistItems = await prisma.shortlistItem.findMany({
    where: {
      profileId: { in: profileIds },
      shortlist: { problemId },
    },
    include: {
      evaluationNotes: true,
      evaluatorAssessments: { where: { evaluatorId: userId } },
    },
  });

  const shortlistItemMap = new Map(shortlistItems.map((si) => [si.profileId, si]));

  const candidates: ComparisonCandidate[] = [];

  for (const pid of profileIds) {
    // Check if researcher or expert
    const [rp, ep] = await Promise.all([
      prisma.researcherProfile.findUnique({
        where: { id: pid },
        include: {
          user: { select: { fullName: true, email: true, avatarUrl: true } },
          institution: { select: { name: true } },
          publications: {
            take: 5,
            orderBy: { year: "desc" },
            select: { id: true, title: true, year: true, venue: true, doi: true, source: true },
          },
          _count: { select: { publications: true } },
        },
      }),
      prisma.expertProfile.findUnique({
        where: { id: pid },
        include: {
          user: { select: { fullName: true, email: true, avatarUrl: true } },
          institution: { select: { name: true } },
        },
      }),
    ]);

    if (!rp && !ep) continue;

    const shortlistItem = shortlistItemMap.get(pid);

    if (rp) {
      const match = await prisma.match.findUnique({
        where: {
          problemId_profileId_profileType: {
            problemId,
            profileId: pid,
            profileType: "researcher",
          },
        },
      });

      const matchBreakdown = match?.scoreBreakdown as Record<string, unknown> | null;
      const matchRationale = match?.rationale as Record<string, unknown> | null;
      const evCoverage = matchBreakdown?.evidence_coverage as { tier?: string } | undefined;
      const compInfo = matchBreakdown?.complementarity as {
        covered_requirements?: string[];
        complementary_to_lead?: string[];
      } | undefined;

      const isSynthetic = rp.user.email.includes("@example.com");
      const isVerified = rp.user.email.includes(".internal") || rp.user.email.includes("openalex+");

      const projects = await prisma.project.findMany({
        where: { ownerProfileId: rp.id, ownerType: "researcher" },
        take: 3,
        orderBy: { year: "desc" },
        select: { id: true, title: true, summary: true, year: true, domain: true, verificationStatus: true, source: true },
      });
      const prjCount = await prisma.project.count({
        where: { ownerProfileId: rp.id, ownerType: "researcher" },
      });

      candidates.push({
        profileId: rp.id,
        profileType: "researcher",
        shortlistItemId: shortlistItem?.id,
        evaluationStatus: shortlistItem?.evaluationStatus,

        displayName: rp.user.fullName || "Researcher",
        title: rp.title,
        institutionName: rp.institution?.name || null,
        department: rp.department,
        bio: rp.bio,
        avatarUrl: rp.user.avatarUrl,
        freshness: classifyFreshness(rp.availabilityConfirmedAt, rp.lastExternalSyncAt),
        orcid: rp.orcid,
        provenance: {
          isSynthetic,
          source: isVerified ? "OpenAlex Verified" : isSynthetic ? "Demonstration Seed" : "Profile Submitted",
          verifiedExternal: isVerified,
        },

        match: match
          ? {
              overallScore: match.score,
              fitLabel: (matchBreakdown?.fit_label as string) || (match.score >= 0.75 ? "Strong Fit" : match.score >= 0.5 ? "Moderate Fit" : "Partial Fit"),
              weightsVersion: (matchBreakdown?.weights_version as string) || "v2.0",
              components: matchBreakdown?.components as Record<string, number> | undefined,
              notEvaluated: matchBreakdown?.not_evaluated as string[] | undefined,
              evidenceCoverageTier: evCoverage?.tier || "Limited",
              coveredRequirements: compInfo?.covered_requirements,
              complementaryToLead: compInfo?.complementary_to_lead,
              rationaleSummary: (matchRationale?.fit_summary as string) || undefined,
              suggestedRole: (matchRationale?.suggested_role as string) || undefined,
            }
          : null,

        primaryExpertise: rp.researchAreas,
        secondaryExpertise: rp.secondaryResearchAreas,
        methods: rp.researchMethods,
        skills: rp.researchInterests,

        publications: rp.publications.map((p) => ({
          id: p.id,
          title: p.title,
          year: p.year,
          venue: p.venue,
          doi: p.doi,
          isSeedDoi: Boolean(p.doi && p.doi.startsWith("10.1016/j.nexus.")),
          source: p.source,
        })),
        totalPublicationsCount: rp._count.publications,

        projects: projects.map((pr) => ({
          id: pr.id,
          title: pr.title,
          summary: pr.summary,
          year: pr.year,
          domain: pr.domain,
          verificationStatus: pr.verificationStatus,
          source: pr.source,
        })),
        totalProjectsCount: prjCount,

        availability: rp.availability,
        weeklyHoursCapacity: rp.weeklyHoursCapacity,
        availabilityFreshness: classifyFreshness(rp.availabilityConfirmedAt, null),
        collaborationInterests: rp.researchInterests,
        engagementTypes: [],

        notesCount: shortlistItem?.evaluationNotes.length || 0,
        assessmentsCount: shortlistItem?.evaluatorAssessments.length || 0,
        currentUserAssessment: shortlistItem?.evaluatorAssessments[0]
          ? {
              researchRelevance: shortlistItem.evaluatorAssessments[0].researchRelevance,
              methodologicalFit: shortlistItem.evaluatorAssessments[0].methodologicalFit,
              practicalExperience: shortlistItem.evaluatorAssessments[0].practicalExperience,
              evidenceStrength: shortlistItem.evaluatorAssessments[0].evidenceStrength,
              interdisciplinaryValue: shortlistItem.evaluatorAssessments[0].interdisciplinaryValue,
              overallImpression: shortlistItem.evaluatorAssessments[0].overallImpression,
              qualitativeComment: shortlistItem.evaluatorAssessments[0].qualitativeComment,
            }
          : null,
      });
    } else if (ep) {
      const match = await prisma.match.findUnique({
        where: {
          problemId_profileId_profileType: {
            problemId,
            profileId: pid,
            profileType: "expert",
          },
        },
      });

      const matchBreakdown = match?.scoreBreakdown as Record<string, unknown> | null;
      const matchRationale = match?.rationale as Record<string, unknown> | null;
      const evCoverage = matchBreakdown?.evidence_coverage as { tier?: string } | undefined;
      const compInfo = matchBreakdown?.complementarity as {
        covered_requirements?: string[];
        complementary_to_lead?: string[];
      } | undefined;

      const isSynthetic = ep.user.email.includes("@example.com");

      const projects = await prisma.project.findMany({
        where: { ownerProfileId: ep.id, ownerType: "expert" },
        take: 3,
        orderBy: { year: "desc" },
        select: { id: true, title: true, summary: true, year: true, domain: true, verificationStatus: true, source: true },
      });
      const prjCount = await prisma.project.count({
        where: { ownerProfileId: ep.id, ownerType: "expert" },
      });

      candidates.push({
        profileId: ep.id,
        profileType: "expert",
        shortlistItemId: shortlistItem?.id,
        evaluationStatus: shortlistItem?.evaluationStatus,

        displayName: ep.user.fullName || "Industry Expert",
        title: ep.jobTitle,
        institutionName: ep.institution?.name || ep.industrySector || null,
        department: null,
        bio: ep.bio,
        avatarUrl: ep.user.avatarUrl,
        yearsExperience: ep.yearsExperience,
        freshness: classifyFreshness(ep.availabilityConfirmedAt, ep.affiliationConfirmedAt),
        provenance: {
          isSynthetic,
          source: isSynthetic ? "Demonstration Seed" : "Industry Practitioner",
          verifiedExternal: false,
        },

        match: match
          ? {
              overallScore: match.score,
              fitLabel: (matchBreakdown?.fit_label as string) || (match.score >= 0.75 ? "Strong Fit" : match.score >= 0.5 ? "Moderate Fit" : "Partial Fit"),
              weightsVersion: (matchBreakdown?.weights_version as string) || "v2.0",
              components: matchBreakdown?.components as Record<string, number> | undefined,
              notEvaluated: matchBreakdown?.not_evaluated as string[] | undefined,
              evidenceCoverageTier: evCoverage?.tier || "Moderate",
              coveredRequirements: compInfo?.covered_requirements,
              complementaryToLead: compInfo?.complementary_to_lead,
              rationaleSummary: (matchRationale?.fit_summary as string) || undefined,
              suggestedRole: (matchRationale?.suggested_role as string) || undefined,
            }
          : null,

        primaryExpertise: ep.specialisations,
        secondaryExpertise: ep.collaborationInterests,
        methods: [],
        skills: ep.engagementTypes,

        publications: [],
        totalPublicationsCount: 0,

        projects: projects.map((pr) => ({
          id: pr.id,
          title: pr.title,
          summary: pr.summary,
          year: pr.year,
          domain: pr.domain,
          verificationStatus: pr.verificationStatus,
          source: pr.source,
        })),
        totalProjectsCount: prjCount,
        workHistory: Array.isArray(ep.workHistory) ? (ep.workHistory as unknown[]) : [],

        availability: ep.availability,
        weeklyHoursCapacity: ep.weeklyHoursCapacity,
        availabilityFreshness: classifyFreshness(ep.availabilityConfirmedAt, null),
        collaborationInterests: ep.collaborationInterests,
        engagementTypes: ep.engagementTypes,

        notesCount: shortlistItem?.evaluationNotes.length || 0,
        assessmentsCount: shortlistItem?.evaluatorAssessments.length || 0,
        currentUserAssessment: shortlistItem?.evaluatorAssessments[0]
          ? {
              researchRelevance: shortlistItem.evaluatorAssessments[0].researchRelevance,
              methodologicalFit: shortlistItem.evaluatorAssessments[0].methodologicalFit,
              practicalExperience: shortlistItem.evaluatorAssessments[0].practicalExperience,
              evidenceStrength: shortlistItem.evaluatorAssessments[0].evidenceStrength,
              interdisciplinaryValue: shortlistItem.evaluatorAssessments[0].interdisciplinaryValue,
              overallImpression: shortlistItem.evaluatorAssessments[0].overallImpression,
              qualitativeComment: shortlistItem.evaluatorAssessments[0].qualitativeComment,
            }
          : null,
      });
    }
  }

  // Find shared skills / domains across all candidates
  const allExpertiseLists = candidates.map((c) =>
    new Set([...c.primaryExpertise, ...c.secondaryExpertise, ...c.skills].map((s) => s.toLowerCase().trim()))
  );
  const sharedSkills: string[] = [];
  if (allExpertiseLists.length >= 2) {
    const first = allExpertiseLists[0];
    for (const item of first) {
      if (allExpertiseLists.every((set) => set.has(item))) {
        sharedSkills.push(item);
      }
    }
  }

  // Generate deterministic comparative insights
  const insights = generateDeterministicInsights(candidates);

  return {
    problemId: problem.id,
    problemTitle: problem.title,
    candidates,
    sharedSkills,
    insights,
    generatedAt: new Date().toISOString(),
  };
}

function generateDeterministicInsights(candidates: ComparisonCandidate[]): ComparativeInsights {
  const strengths: ComparativeInsights["strengths"] = [];
  const evaluationGaps: ComparativeInsights["evaluationGaps"] = [];
  const complementarity: ComparativeInsights["complementarity"] = [];

  // 1. Identify individual strengths
  for (const c of candidates) {
    const highlights: string[] = [];
    const detailsList: string[] = [];

    if (c.profileType === "researcher" && c.totalPublicationsCount > 0) {
      highlights.push("Scholarly Output");
      detailsList.push(
        `${c.totalPublicationsCount} indexed publication${c.totalPublicationsCount === 1 ? "" : "s"}${
          c.provenance.verifiedExternal ? " verified through OpenAlex" : ""
        }.`
      );
    } else if (c.profileType === "expert") {
      highlights.push("Applied Industry Experience");
      detailsList.push(
        `${c.yearsExperience ? `${c.yearsExperience}+ years of ` : ""}industry practitioner expertise in ${
          c.institutionName || "applied technologies"
        }.`
      );
    }

    if (c.match?.evidenceCoverageTier === "Strong") {
      highlights.push("Strong Evidence Coverage");
      detailsList.push("High volume of verifiable supporting records directly linked to challenge facets.");
    }

    if (c.methods.length > 0) {
      highlights.push("Methodological Rigor");
      detailsList.push(`Specialized methods: ${c.methods.slice(0, 3).join(", ")}.`);
    }

    if (c.availability === "open" && c.availabilityFreshness === "recently_confirmed") {
      highlights.push("Confirmed Availability");
      detailsList.push(`Recently verified capacity of ${c.weeklyHoursCapacity} hrs/week.`);
    }

    strengths.push({
      candidateId: c.profileId,
      candidateName: c.displayName,
      highlight: highlights.join(" & ") || "Relevant Domain Knowledge",
      details: detailsList.join(" ") || "Offers competencies aligned with challenge criteria.",
    });

    // 2. Identify evaluation gaps
    const gaps: string[] = [];
    if (c.availabilityFreshness === "unknown_freshness" || c.availabilityFreshness === "older_information") {
      gaps.push("Availability has not been recently confirmed by the profile owner.");
    }
    if (!c.institutionName) {
      gaps.push("Current institutional affiliation is not formally verified.");
    }
    if (c.profileType === "researcher" && !c.orcid) {
      gaps.push("No verified ORCID identifier attached to this profile.");
    }
    if (c.projects.length === 0 && c.totalProjectsCount === 0) {
      gaps.push("No documented practical project records in indexed data.");
    }
    if (c.provenance.isSynthetic) {
      gaps.push("Profile belongs to demonstration dataset; verify real credentials prior to outreach.");
    }

    evaluationGaps.push({
      candidateId: c.profileId,
      candidateName: c.displayName,
      gaps: gaps.length > 0 ? gaps : ["No major documentation gaps identified in available profile data."],
    });
  }

  // 3. Identify pairwise complementarity
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];

      const aSkills = new Set([...a.primaryExpertise, ...a.secondaryExpertise, ...a.skills].map((s) => s.toLowerCase()));
      const bSkills = new Set([...b.primaryExpertise, ...b.secondaryExpertise, ...b.skills].map((s) => s.toLowerCase()));

      const overlap: string[] = [];
      const distinctA: string[] = [];
      const distinctB: string[] = [];

      for (const s of aSkills) {
        if (bSkills.has(s)) overlap.push(s);
        else distinctA.push(s);
      }
      for (const s of bSkills) {
        if (!aSkills.has(s)) distinctB.push(s);
      }

      let synergy = "Complementary expertise across theoretical and practical facets.";
      if (a.profileType === "researcher" && b.profileType === "expert") {
        synergy = `${a.displayName} offers academic research & scientific methodology, complemented by ${b.displayName}'s industry execution and field deployment experience.`;
      } else if (a.profileType === "expert" && b.profileType === "researcher") {
        synergy = `${b.displayName} provides academic evidence and research depth, while ${a.displayName} contributes commercial translation and applied engineering.`;
      } else if (distinctA.length > 0 && distinctB.length > 0) {
        synergy = `Different specialized focus areas: ${a.displayName} specializes in ${distinctA.slice(0, 2).join(", ")}, whereas ${b.displayName} brings ${distinctB.slice(0, 2).join(", ")}.`;
      }

      complementarity.push({
        pair: [a.profileId, b.profileId],
        pairNames: [a.displayName, b.displayName],
        synergy,
        overlappingSkills: overlap.slice(0, 5),
        distinctCapabilities: {
          first: distinctA.slice(0, 4),
          second: distinctB.slice(0, 4),
        },
      });
    }
  }

  return {
    strengths,
    complementarity,
    evaluationGaps,
    aiSynthesis: null,
  };
}
