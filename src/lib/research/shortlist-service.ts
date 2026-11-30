import prisma from "@/lib/db";
import { CandidateEvalStatus, ProfileType } from "@prisma/client";
import { classifyFreshness, FreshnessState } from "@/lib/research/profile-foundation";
import { recordAuditEvent } from "@/lib/privacy/audit";

export type ShortlistCandidateItem = {
  id: string;
  shortlistId: string;
  problemId: string;
  profileId: string;
  profileType: "researcher" | "expert";
  evaluationStatus: CandidateEvalStatus;
  createdAt: string;
  updatedAt: string;

  displayName: string;
  title: string | null;
  institutionName: string | null;
  department?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  availability: string;
  weeklyHoursCapacity: number;
  freshness: FreshnessState;
  provenance: {
    isSynthetic: boolean;
    source: string;
    verifiedExternal: boolean;
  };

  // Expertise & areas
  primaryExpertise: string[];
  secondaryExpertise: string[];
  skills: string[];

  // Challenge-specific Match data if run
  match: {
    id: string;
    score: number;
    scoreBreakdown: Record<string, unknown> | null;
    evidenceCoverageTier?: string;
    fitLabel?: string;
    rationaleSummary?: string;
    suggestedRole?: string;
  } | null;

  // Evidence overview
  publicationsCount: number;
  projectsCount: number;
  topEvidenceSummary?: string[];

  // Evaluation & notes
  notesCount: number;
  notes: Array<{
    id: string;
    content: string;
    authorId: string;
    authorName: string;
    createdAt: string;
    updatedAt: string;
  }>;
  assessmentsCount: number;
  currentUserAssessment?: {
    researchRelevance?: number | null;
    methodologicalFit?: number | null;
    practicalExperience?: number | null;
    evidenceStrength?: number | null;
    interdisciplinaryValue?: number | null;
    overallImpression?: number | null;
    qualitativeComment?: string | null;
    updatedAt: string;
  } | null;

  latestDecision?: {
    action: string;
    actorName: string;
    previousStatus: CandidateEvalStatus | null;
    newStatus: CandidateEvalStatus | null;
    createdAt: string;
  } | null;
};

export async function assertProblemShortlistAccess(
  problemId: string,
  userId: string,
  role: string,
  requiredOperation: "view" | "edit" = "view"
) {
  const problem = await prisma.problem.findUnique({
    where: { id: problemId },
    select: {
      id: true,
      title: true,
      submitterId: true,
      organisationId: true,
      status: true,
      visibility: true,
      deletedAt: true,
    },
  });
  if (!problem) {
    throw new Error("PROBLEM_NOT_FOUND");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, organisationId: true },
  });

  const grant = await prisma.challengeCollaborator.findFirst({
    where: { problemId, userId },
    select: { status: true, permissionLevel: true },
  });

  const isOwner = Boolean((user?.id || userId) === problem.submitterId);
  const isAdmin = Boolean((user?.role || role) === "admin");
  const isCollaborator = Boolean(grant && grant.status === "accepted");
  const isOrgMember = Boolean(
    user?.organisationId &&
      problem.organisationId &&
      user.organisationId === problem.organisationId
  );

  if (!isOwner && !isAdmin && !isCollaborator && !isOrgMember) {
    throw new Error("ACCESS_DENIED: Only challenge owners, permitted collaborators, or administrators can access private candidate shortlists.");
  }

  if (
    requiredOperation === "edit" &&
    isCollaborator &&
    !isOwner &&
    !isAdmin &&
    grant?.permissionLevel === "view"
  ) {
    throw new Error(
      "ACCESS_DENIED: View-only collaborators cannot modify candidate shortlists or evaluations."
    );
  }

  return { problem };
}

export async function getOrCreateDefaultShortlist(problemId: string, userId: string) {
  let shortlist = await prisma.shortlist.findFirst({
    where: { problemId, createdBy: userId },
  });
  if (!shortlist) {
    shortlist = await prisma.shortlist.create({
      data: {
        problemId,
        createdBy: userId,
        name: "Evaluated Candidates Shortlist",
      },
    });
  }
  return shortlist;
}

export async function getChallengeShortlistEnriched(
  problemId: string,
  userId: string,
  userRole: string
): Promise<{
  shortlistId: string;
  problemId: string;
  items: ShortlistCandidateItem[];
  counts: {
    total: number;
    saved: number;
    under_review: number;
    strong_candidate: number;
    selected: number;
    not_selected: number;
  };
}> {
  await assertProblemShortlistAccess(problemId, userId, userRole, "view");

  const shortlist = await getOrCreateDefaultShortlist(problemId, userId);

  const rawItems = await prisma.shortlistItem.findMany({
    where: { shortlistId: shortlist.id },
    include: {
      evaluationNotes: {
        include: { author: { select: { id: true, fullName: true, role: true } } },
        orderBy: { createdAt: "desc" },
      },
      evaluatorAssessments: {
        include: { evaluator: { select: { id: true, fullName: true } } },
      },
      decisionHistory: {
        include: { actor: { select: { id: true, fullName: true } } },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const enrichedItems: ShortlistCandidateItem[] = [];

  for (const item of rawItems) {
    let displayName = "Unknown Candidate";
    let title: string | null = null;
    let institutionName: string | null = null;
    let department: string | null = null;
    let bio: string | null = null;
    let avatarUrl: string | null = null;
    let availability = "open";
    let weeklyHoursCapacity = 10;
    let freshness: FreshnessState = "unknown_freshness";
    let isSynthetic = false;
    let verifiedExternal = false;
    let source = "user_submitted";
    let primaryExpertise: string[] = [];
    let secondaryExpertise: string[] = [];
    let skills: string[] = [];
    let publicationsCount = 0;
    let projectsCount = 0;

    if (item.profileType === "researcher") {
      const rp = await prisma.researcherProfile.findUnique({
        where: { id: item.profileId },
        include: {
          user: { select: { fullName: true, email: true, avatarUrl: true } },
          institution: { select: { name: true } },
          publications: { select: { id: true, title: true, year: true, doi: true }, take: 3 },
          _count: { select: { publications: true } },
        },
      });

      if (rp) {
        displayName = rp.user.fullName || "Researcher";
        avatarUrl = rp.user.avatarUrl;
        title = rp.title;
        department = rp.department;
        bio = rp.bio;
        institutionName = rp.institution?.name || null;
        availability = rp.availability;
        weeklyHoursCapacity = rp.weeklyHoursCapacity;
        freshness = classifyFreshness(rp.availabilityConfirmedAt, rp.lastExternalSyncAt);
        primaryExpertise = rp.researchAreas;
        secondaryExpertise = rp.secondaryResearchAreas;
        skills = rp.researchInterests;
        publicationsCount = rp._count.publications;

        if (rp.user.email.includes(".internal") || rp.user.email.includes("openalex+")) {
          verifiedExternal = true;
          source = "OpenAlex Verified";
        } else if (rp.user.email.includes("@example.com")) {
          isSynthetic = true;
          source = "Demonstration Seed";
        }
      }
    } else {
      const ep = await prisma.expertProfile.findUnique({
        where: { id: item.profileId },
        include: {
          user: { select: { fullName: true, email: true, avatarUrl: true } },
          institution: { select: { name: true } },
        },
      });

      if (ep) {
        displayName = ep.user.fullName || "Industry Expert";
        avatarUrl = ep.user.avatarUrl;
        title = ep.jobTitle;
        bio = ep.bio;
        institutionName = ep.institution?.name || ep.industrySector || null;
        availability = ep.availability;
        weeklyHoursCapacity = ep.weeklyHoursCapacity;
        freshness = classifyFreshness(ep.availabilityConfirmedAt, ep.affiliationConfirmedAt);
        primaryExpertise = ep.specialisations;
        secondaryExpertise = ep.collaborationInterests;
        skills = ep.engagementTypes;

        if (ep.user.email.includes("@example.com")) {
          isSynthetic = true;
          source = "Demonstration Seed";
        } else {
          source = "Industry Practitioner";
        }

        const prjCount = await prisma.project.count({
          where: { ownerProfileId: ep.id, ownerType: "expert" },
        });
        projectsCount = prjCount;
      }
    }

    // Challenge match record if present
    const match = await prisma.match.findUnique({
      where: {
        problemId_profileId_profileType: {
          problemId,
          profileId: item.profileId,
          profileType: item.profileType,
        },
      },
      select: {
        id: true,
        score: true,
        scoreBreakdown: true,
        rationale: true,
      },
    });

    let matchData: ShortlistCandidateItem["match"] = null;
    if (match) {
      const breakdown = match.scoreBreakdown as Record<string, unknown> | null;
      const rationale = match.rationale as Record<string, unknown> | null;
      const evidenceCoverage = breakdown?.evidence_coverage as { tier?: string } | undefined;

      matchData = {
        id: match.id,
        score: match.score,
        scoreBreakdown: breakdown,
        evidenceCoverageTier: evidenceCoverage?.tier,
        fitLabel: (breakdown?.fit_label as string) || (match.score >= 0.75 ? "Strong" : match.score >= 0.5 ? "Moderate" : "Partial"),
        rationaleSummary: (rationale?.fit_summary as string) || undefined,
        suggestedRole: (rationale?.suggested_role as string) || undefined,
      };
    }

    const userAssessment = item.evaluatorAssessments.find((ea) => ea.evaluatorId === userId);

    enrichedItems.push({
      id: item.id,
      shortlistId: item.shortlistId,
      problemId,
      profileId: item.profileId,
      profileType: item.profileType,
      evaluationStatus: item.evaluationStatus,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),

      displayName,
      title,
      institutionName,
      department,
      bio,
      avatarUrl,
      availability,
      weeklyHoursCapacity,
      freshness,
      provenance: {
        isSynthetic,
        source,
        verifiedExternal,
      },

      primaryExpertise,
      secondaryExpertise,
      skills,

      match: matchData,
      publicationsCount,
      projectsCount,

      notesCount: item.evaluationNotes.length,
      notes: item.evaluationNotes.map((n) => ({
        id: n.id,
        content: n.content,
        authorId: n.authorId,
        authorName: n.author.fullName || "Evaluator",
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
      })),
      assessmentsCount: item.evaluatorAssessments.length,
      currentUserAssessment: userAssessment
        ? {
            researchRelevance: userAssessment.researchRelevance,
            methodologicalFit: userAssessment.methodologicalFit,
            practicalExperience: userAssessment.practicalExperience,
            evidenceStrength: userAssessment.evidenceStrength,
            interdisciplinaryValue: userAssessment.interdisciplinaryValue,
            overallImpression: userAssessment.overallImpression,
            qualitativeComment: userAssessment.qualitativeComment,
            updatedAt: userAssessment.updatedAt.toISOString(),
          }
        : null,

      latestDecision: item.decisionHistory[0]
        ? {
            action: item.decisionHistory[0].action,
            actorName: item.decisionHistory[0].actor.fullName || "User",
            previousStatus: item.decisionHistory[0].previousStatus,
            newStatus: item.decisionHistory[0].newStatus,
            createdAt: item.decisionHistory[0].createdAt.toISOString(),
          }
        : null,
    });
  }

  const counts = {
    total: enrichedItems.length,
    saved: enrichedItems.filter((i) => i.evaluationStatus === "saved").length,
    under_review: enrichedItems.filter((i) => i.evaluationStatus === "under_review").length,
    strong_candidate: enrichedItems.filter((i) => i.evaluationStatus === "strong_candidate").length,
    selected: enrichedItems.filter((i) => i.evaluationStatus === "selected").length,
    not_selected: enrichedItems.filter((i) => i.evaluationStatus === "not_selected").length,
  };

  return {
    shortlistId: shortlist.id,
    problemId,
    items: enrichedItems,
    counts,
  };
}

export async function addCandidateToShortlist(data: {
  problemId: string;
  profileId: string;
  profileType: ProfileType;
  userId: string;
  userRole: string;
  initialStatus?: CandidateEvalStatus;
  note?: string;
}) {
  await assertProblemShortlistAccess(data.problemId, data.userId, data.userRole, "edit");

  const shortlist = await getOrCreateDefaultShortlist(data.problemId, data.userId);

  // Check if candidate exists
  const existing = await prisma.shortlistItem.findUnique({
    where: {
      shortlistId_profileId_profileType: {
        shortlistId: shortlist.id,
        profileId: data.profileId,
        profileType: data.profileType,
      },
    },
    include: { evaluationNotes: true },
  });

  if (existing) {
    if (data.note && data.note.trim()) {
      await prisma.evaluationNote.create({
        data: {
          shortlistItemId: existing.id,
          authorId: data.userId,
          content: data.note.trim(),
        },
      });
    }
    return { item: existing, alreadyShortlisted: true };
  }

  const item = await prisma.$transaction(async (tx) => {
    const created = await tx.shortlistItem.create({
      data: {
        shortlistId: shortlist.id,
        profileId: data.profileId,
        profileType: data.profileType,
        evaluationStatus: data.initialStatus || CandidateEvalStatus.saved,
      },
    });

    if (data.note && data.note.trim()) {
      await tx.evaluationNote.create({
        data: {
          shortlistItemId: created.id,
          authorId: data.userId,
          content: data.note.trim(),
        },
      });
    }

    await tx.shortlistDecisionLog.create({
      data: {
        shortlistItemId: created.id,
        actorId: data.userId,
        action: "added",
        previousStatus: null,
        newStatus: data.initialStatus || CandidateEvalStatus.saved,
        meta: {
          profileId: data.profileId,
          profileType: data.profileType,
          problemId: data.problemId,
        },
      },
    });

    return created;
  });

  await recordAuditEvent({
    actorId: data.userId,
    action: "shortlist_candidate_added",
    entityType: "shortlist_item",
    entityId: item.id,
    meta: {
      problemId: data.problemId,
      profileId: data.profileId,
      profileType: data.profileType,
    },
  });

  return { item, alreadyShortlisted: false };
}

export async function removeCandidateFromShortlist(
  shortlistItemId: string,
  userId: string,
  userRole: string
) {
  const item = await prisma.shortlistItem.findUnique({
    where: { id: shortlistItemId },
    include: { shortlist: true },
  });
  if (!item) {
    throw new Error("SHORTLIST_ITEM_NOT_FOUND");
  }

  await assertProblemShortlistAccess(item.shortlist.problemId, userId, userRole, "edit");

  await prisma.shortlistDecisionLog.create({
    data: {
      shortlistItemId: item.id,
      actorId: userId,
      action: "removed",
      previousStatus: item.evaluationStatus,
      newStatus: null,
      meta: { problemId: item.shortlist.problemId, profileId: item.profileId },
    },
  });

  await prisma.shortlistItem.delete({
    where: { id: shortlistItemId },
  });

  await recordAuditEvent({
    actorId: userId,
    action: "shortlist_candidate_removed",
    entityType: "shortlist_item",
    entityId: shortlistItemId,
    meta: {
      problemId: item.shortlist.problemId,
      profileId: item.profileId,
    },
  });

  return { success: true, removedId: shortlistItemId };
}

export async function updateCandidateEvaluationStatus(
  shortlistItemId: string,
  userId: string,
  userRole: string,
  newStatus: CandidateEvalStatus
) {
  const item = await prisma.shortlistItem.findUnique({
    where: { id: shortlistItemId },
    include: { shortlist: true },
  });
  if (!item) {
    throw new Error("SHORTLIST_ITEM_NOT_FOUND");
  }

  await assertProblemShortlistAccess(item.shortlist.problemId, userId, userRole, "edit");

  const prevStatus = item.evaluationStatus;
  if (prevStatus === newStatus) {
    return { item, changed: false };
  }

  const action =
    newStatus === "selected"
      ? "selected"
      : newStatus === "not_selected"
      ? "deselected"
      : "status_changed";

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.shortlistItem.update({
      where: { id: shortlistItemId },
      data: { evaluationStatus: newStatus },
    });

    await tx.shortlistDecisionLog.create({
      data: {
        shortlistItemId,
        actorId: userId,
        action,
        previousStatus: prevStatus,
        newStatus,
        meta: { problemId: item.shortlist.problemId },
      },
    });

    return res;
  });

  await recordAuditEvent({
    actorId: userId,
    action: `shortlist_status_${newStatus}`,
    entityType: "shortlist_item",
    entityId: shortlistItemId,
    meta: {
      previousStatus: prevStatus,
      newStatus,
      problemId: item.shortlist.problemId,
    },
  });

  return { item: updated, changed: true };
}

export async function addEvaluationNote(
  shortlistItemId: string,
  authorId: string,
  authorRole: string,
  content: string
) {
  if (!content || !content.trim()) {
    throw new Error("NOTE_EMPTY");
  }

  const item = await prisma.shortlistItem.findUnique({
    where: { id: shortlistItemId },
    include: { shortlist: true },
  });
  if (!item) {
    throw new Error("SHORTLIST_ITEM_NOT_FOUND");
  }

  await assertProblemShortlistAccess(item.shortlist.problemId, authorId, authorRole, "edit");

  const note = await prisma.$transaction(async (tx) => {
    const created = await tx.evaluationNote.create({
      data: {
        shortlistItemId,
        authorId,
        content: content.trim(),
      },
      include: {
        author: { select: { id: true, fullName: true, role: true } },
      },
    });

    await tx.shortlistDecisionLog.create({
      data: {
        shortlistItemId,
        actorId: authorId,
        action: "note_added",
        previousStatus: item.evaluationStatus,
        newStatus: item.evaluationStatus,
        meta: { noteId: created.id },
      },
    });

    return created;
  });

  return note;
}

export async function updateEvaluationNote(
  noteId: string,
  authorId: string,
  authorRole: string,
  content: string
) {
  if (!content || !content.trim()) {
    throw new Error("NOTE_EMPTY");
  }

  const note = await prisma.evaluationNote.findUnique({
    where: { id: noteId },
    include: { shortlistItem: { include: { shortlist: true } } },
  });
  if (!note) {
    throw new Error("NOTE_NOT_FOUND");
  }

  if (note.authorId !== authorId && authorRole !== "admin") {
    throw new Error("FORBIDDEN_NOTE_OWNERSHIP");
  }

  const updated = await prisma.evaluationNote.update({
    where: { id: noteId },
    data: { content: content.trim() },
    include: {
      author: { select: { id: true, fullName: true, role: true } },
    },
  });

  return updated;
}

export async function deleteEvaluationNote(
  noteId: string,
  authorId: string,
  authorRole: string
) {
  const note = await prisma.evaluationNote.findUnique({
    where: { id: noteId },
  });
  if (!note) {
    throw new Error("NOTE_NOT_FOUND");
  }

  if (note.authorId !== authorId && authorRole !== "admin") {
    throw new Error("FORBIDDEN_NOTE_OWNERSHIP");
  }

  await prisma.evaluationNote.delete({
    where: { id: noteId },
  });

  return { success: true, deletedId: noteId };
}

export async function saveEvaluatorAssessment(
  shortlistItemId: string,
  evaluatorId: string,
  evaluatorRole: string,
  data: {
    researchRelevance?: number | null;
    methodologicalFit?: number | null;
    practicalExperience?: number | null;
    evidenceStrength?: number | null;
    interdisciplinaryValue?: number | null;
    overallImpression?: number | null;
    qualitativeComment?: string | null;
  }
) {
  const item = await prisma.shortlistItem.findUnique({
    where: { id: shortlistItemId },
    include: { shortlist: true },
  });
  if (!item) {
    throw new Error("SHORTLIST_ITEM_NOT_FOUND");
  }

  await assertProblemShortlistAccess(item.shortlist.problemId, evaluatorId, evaluatorRole, "edit");

  const assessment = await prisma.$transaction(async (tx) => {
    const upserted = await tx.evaluatorAssessment.upsert({
      where: {
        shortlistItemId_evaluatorId: {
          shortlistItemId,
          evaluatorId,
        },
      },
      create: {
        shortlistItemId,
        evaluatorId,
        researchRelevance: data.researchRelevance,
        methodologicalFit: data.methodologicalFit,
        practicalExperience: data.practicalExperience,
        evidenceStrength: data.evidenceStrength,
        interdisciplinaryValue: data.interdisciplinaryValue,
        overallImpression: data.overallImpression,
        qualitativeComment: data.qualitativeComment,
      },
      update: {
        researchRelevance: data.researchRelevance,
        methodologicalFit: data.methodologicalFit,
        practicalExperience: data.practicalExperience,
        evidenceStrength: data.evidenceStrength,
        interdisciplinaryValue: data.interdisciplinaryValue,
        overallImpression: data.overallImpression,
        qualitativeComment: data.qualitativeComment,
      },
    });

    await tx.shortlistDecisionLog.create({
      data: {
        shortlistItemId,
        actorId: evaluatorId,
        action: "assessment_recorded",
        previousStatus: item.evaluationStatus,
        newStatus: item.evaluationStatus,
        meta: {
          overallImpression: data.overallImpression,
        },
      },
    });

    return upserted;
  });

  return assessment;
}

export async function getCandidateDecisionHistory(
  shortlistItemId: string,
  userId: string,
  userRole: string
) {
  const item = await prisma.shortlistItem.findUnique({
    where: { id: shortlistItemId },
    include: { shortlist: true },
  });
  if (!item) {
    throw new Error("SHORTLIST_ITEM_NOT_FOUND");
  }

  await assertProblemShortlistAccess(item.shortlist.problemId, userId, userRole, "view");

  const logs = await prisma.shortlistDecisionLog.findMany({
    where: { shortlistItemId },
    include: {
      actor: { select: { id: true, fullName: true, role: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return logs.map((log) => ({
    id: log.id,
    action: log.action,
    actorId: log.actorId,
    actorName: log.actor.fullName || "User",
    actorRole: log.actor.role,
    previousStatus: log.previousStatus,
    newStatus: log.newStatus,
    meta: log.meta,
    createdAt: log.createdAt.toISOString(),
  }));
}
