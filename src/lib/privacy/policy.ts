/**
 * Centralized Phase 9 Authorisation Policy & Field-Level Visibility Sanitisation.
 * Single source of truth for Next.js routes, attachment access, and discovery filtering.
 */

export type ChallengeVisibilityMode =
  | "public"
  | "private"
  | "organisation_only"
  | "restricted_collaboration";

export type ResourceOperation =
  | "view"
  | "edit"
  | "delete"
  | "download_attachment"
  | "share"
  | "invite"
  | "revoke"
  | "export"
  | "manage_visibility"
  | "publish"
  | "unpublish"
  | "moderate";

export type ActorContext = {
  id: string;
  role: string;
  organisationId?: string | null;
} | null;

export type ProblemResourceContext = {
  id: string;
  submitterId: string;
  visibility: string;
  status: string;
  organisationId?: string | null;
  deletedAt?: Date | null;
};

export type CollaboratorGrantContext = {
  status: string; // "pending" | "accepted" | "rejected" | "revoked"
  permissionLevel: string; // "view" | "comment" | "edit"
} | null;

export type AccessDecision = {
  allowed: boolean;
  reason: string;
  isOwner: boolean;
  isAdmin: boolean;
  isCollaborator: boolean;
  isOrgMember: boolean;
};

export function evaluateProblemAccess(
  actor: ActorContext,
  problem: ProblemResourceContext,
  collaboratorGrant: CollaboratorGrantContext,
  operation: ResourceOperation
): AccessDecision {
  if (problem.deletedAt) {
    return {
      allowed: false,
      reason: "Resource has been deleted.",
      isOwner: false,
      isAdmin: false,
      isCollaborator: false,
      isOrgMember: false,
    };
  }

  const isOwner = Boolean(actor && actor.id === problem.submitterId);
  const isAdmin = Boolean(actor && actor.role === "admin");
  const isCollaborator = Boolean(
    actor &&
      collaboratorGrant &&
      collaboratorGrant.status === "accepted" &&
      !isOwner
  );
  const isOrgMember = Boolean(
    actor &&
      problem.organisationId &&
      actor.organisationId &&
      actor.organisationId === problem.organisationId
  );

  // Drafts are strictly private to owner (or audited admin for support/moderation)
  if (problem.status === "draft") {
    const allowed = isOwner || (isAdmin && (operation === "view" || operation === "moderate"));
    return {
      allowed,
      reason: allowed ? "Owner/admin draft access" : "Drafts are private to their owner.",
      isOwner,
      isAdmin,
      isCollaborator: false,
      isOrgMember: false,
    };
  }

  // Owner-only management operations (collaborators can never change visibility, invite, revoke, or delete)
  if (
    operation === "delete" ||
    operation === "share" ||
    operation === "invite" ||
    operation === "revoke" ||
    operation === "manage_visibility" ||
    operation === "publish" ||
    operation === "unpublish" ||
    operation === "export"
  ) {
    const allowed = isOwner || isAdmin;
    return {
      allowed,
      reason: allowed ? "Owner/admin management permission" : "Only the challenge owner can perform this action.",
      isOwner,
      isAdmin,
      isCollaborator,
      isOrgMember,
    };
  }

  if (operation === "moderate") {
    return {
      allowed: isAdmin,
      reason: isAdmin ? "Administrator moderation" : "Only administrators can moderate challenges.",
      isOwner,
      isAdmin,
      isCollaborator,
      isOrgMember,
    };
  }

  if (operation === "edit") {
    const collabCanEdit = isCollaborator && collaboratorGrant?.permissionLevel === "edit";
    const allowed = isOwner || isAdmin || collabCanEdit;
    return {
      allowed,
      reason: allowed ? "Edit permission granted" : "You do not have edit permission for this challenge.",
      isOwner,
      isAdmin,
      isCollaborator,
      isOrgMember,
    };
  }

  if (operation === "download_attachment") {
    // Public visibility does NOT expose private uploaded source attachments to arbitrary public visitors
    const allowed =
      isOwner ||
      isAdmin ||
      isCollaborator ||
      (problem.visibility === "organisation_only" && isOrgMember);
    return {
      allowed,
      reason: allowed
        ? "Authorised attachment access"
        : "Uploaded source attachments are restricted to the owner, authorised collaborators, or organisation members.",
      isOwner,
      isAdmin,
      isCollaborator,
      isOrgMember,
    };
  }

  // operation === "view"
  if (isOwner || isAdmin) {
    return { allowed: true, reason: "Owner/admin view", isOwner, isAdmin, isCollaborator, isOrgMember };
  }
  if (problem.visibility === "public") {
    return { allowed: true, reason: "Public challenge", isOwner, isAdmin, isCollaborator, isOrgMember };
  }
  if (problem.visibility === "organisation_only" && isOrgMember) {
    return { allowed: true, reason: "Organisation member view", isOwner, isAdmin, isCollaborator, isOrgMember };
  }
  if (problem.visibility === "restricted_collaboration" && isCollaborator) {
    return { allowed: true, reason: "Collaborator view", isOwner, isAdmin, isCollaborator, isOrgMember };
  }

  return {
    allowed: false,
    reason: "You do not have permission to view this challenge.",
    isOwner,
    isAdmin,
    isCollaborator,
    isOrgMember,
  };
}

/**
 * Strip sensitive internal/contact/raw-source fields from public or non-owner views.
 */
export function sanitizeProblemForViewer<T extends Record<string, unknown>>(
  problem: T,
  decision: AccessDecision
): T {
  if (decision.isOwner || decision.isAdmin) {
    return problem;
  }
  const clone: Record<string, unknown> = { ...problem };
  // Never leak private raw source text, draftState, or submitter email to non-owners
  delete clone.originalText;
  delete clone.extractedText;
  delete clone.draftState;
  if (clone.submitter && typeof clone.submitter === "object") {
    const sub = { ...(clone.submitter as Record<string, unknown>) };
    delete sub.email;
    clone.submitter = sub;
  }
  if (!decision.isCollaborator && !decision.isOrgMember) {
    delete clone.submissionAssets;
  }
  return clone as T;
}
