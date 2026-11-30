export type FreshnessState =
  | "recently_confirmed"
  | "externally_updated"
  | "older_information"
  | "unknown_freshness";

export type ExpertiseSupportLevel =
  | "independently_verified"
  | "multi_source_supported"
  | "publication_supported"
  | "project_supported"
  | "self_declared"
  | "insufficient_evidence";

export type FieldVerificationStatus =
  | "independently_verified"
  | "externally_sourced"
  | "user_confirmed"
  | "self_declared"
  | "demonstration_seed"
  | "unverified"
  | "outdated";

export type EvidenceLinkInput = {
  evidenceType: "publication" | "project" | "external_record" | "experience" | "institution" | "user_statement";
  evidenceId: string;
  sourceProvider?: string | null;
  isSynthetic?: boolean;
};

export function classifyFreshness(
  confirmedAt: Date | string | null | undefined,
  externalSyncAt?: Date | string | null | undefined,
  now: Date = new Date()
): FreshnessState {
  const toMs = (d: Date | string | null | undefined): number | null => {
    if (!d) return null;
    const ms = typeof d === "string" ? Date.parse(d) : d.getTime();
    return Number.isFinite(ms) ? ms : null;
  };

  const nowMs = now.getTime();
  const confMs = toMs(confirmedAt);
  const extMs = toMs(externalSyncAt);
  const DAY_MS = 24 * 60 * 60 * 1000;

  if (confMs !== null) {
    if (nowMs - confMs <= 90 * DAY_MS) return "recently_confirmed";
    if (extMs !== null && nowMs - extMs <= 180 * DAY_MS) return "externally_updated";
    return "older_information";
  }

  if (extMs !== null) {
    return nowMs - extMs <= 180 * DAY_MS ? "externally_updated" : "older_information";
  }

  return "unknown_freshness";
}

export function evaluateExpertiseSupport(
  links: EvidenceLinkInput[],
  options?: { independentlyVerified?: boolean }
): {
  supportLevel: ExpertiseSupportLevel;
  evidenceCount: number;
  nonSyntheticCount: number;
} {
  const nonSynthetic = links.filter((l) => !l.isSynthetic);
  const hasPub = nonSynthetic.some((l) => l.evidenceType === "publication");
  const hasProj = nonSynthetic.some((l) => l.evidenceType === "project" || l.evidenceType === "experience");
  const hasExt = nonSynthetic.some((l) => l.evidenceType === "external_record");
  const hasUserStmt = nonSynthetic.some((l) => l.evidenceType === "user_statement");

  const distinctSources = new Set(
    nonSynthetic.map((l) => `${l.evidenceType}:${l.sourceProvider ?? "local"}`)
  );

  if (options?.independentlyVerified && nonSynthetic.length > 0) {
    return {
      supportLevel: "independently_verified",
      evidenceCount: links.length,
      nonSyntheticCount: nonSynthetic.length,
    };
  }

  if (distinctSources.size >= 2 && (hasPub || hasProj || hasExt)) {
    return {
      supportLevel: "multi_source_supported",
      evidenceCount: links.length,
      nonSyntheticCount: nonSynthetic.length,
    };
  }

  if (hasPub) {
    return {
      supportLevel: "publication_supported",
      evidenceCount: links.length,
      nonSyntheticCount: nonSynthetic.length,
    };
  }

  if (hasProj) {
    return {
      supportLevel: "project_supported",
      evidenceCount: links.length,
      nonSyntheticCount: nonSynthetic.length,
    };
  }

  if (hasUserStmt) {
    return {
      supportLevel: "self_declared",
      evidenceCount: links.length,
      nonSyntheticCount: nonSynthetic.length,
    };
  }

  return {
    supportLevel: "insufficient_evidence",
    evidenceCount: links.length,
    nonSyntheticCount: nonSynthetic.length,
  };
}

export type ProfileCompletenessReport = {
  profileType: "researcher" | "expert";
  score: number;
  completedFields: string[];
  missingFields: string[];
  unconfirmedFields: string[];
  availabilityFreshness: FreshnessState;
  affiliationFreshness: FreshnessState;
};

export function evaluateProfileCompleteness(input: {
  profileType: "researcher" | "expert";
  bio?: string | null;
  institutionId?: string | null;
  titleOrJobTitle?: string | null;
  orcid?: string | null;
  researchAreasCount?: number;
  skillsCount?: number;
  publicationsCount?: number;
  projectsOrWorkHistoryCount?: number;
  availabilityConfirmedAt?: Date | string | null;
  affiliationConfirmedAt?: Date | string | null;
  lastExternalSyncAt?: Date | string | null;
}): ProfileCompletenessReport {
  const checks: Array<[string, boolean]> = [
    ["bio", Boolean(input.bio && input.bio.trim().length >= 20)],
    ["institution", Boolean(input.institutionId)],
    ["designation", Boolean(input.titleOrJobTitle && input.titleOrJobTitle.trim().length > 0)],
    ["skills_or_areas", (input.researchAreasCount ?? 0) > 0 || (input.skillsCount ?? 0) > 0],
    [
      input.profileType === "researcher" ? "publications_or_projects" : "experience_or_projects",
      input.profileType === "researcher"
        ? (input.publicationsCount ?? 0) > 0 || (input.projectsOrWorkHistoryCount ?? 0) > 0
        : (input.projectsOrWorkHistoryCount ?? 0) > 0,
    ],
  ];

  if (input.profileType === "researcher") {
    checks.push(["orcid", Boolean(input.orcid && input.orcid.trim().length > 0)]);
  }

  const completedFields = checks.filter(([, ok]) => ok).map(([name]) => name);
  const missingFields = checks.filter(([, ok]) => !ok).map(([name]) => name);
  const availabilityFreshness = classifyFreshness(input.availabilityConfirmedAt, null);
  const affiliationFreshness = classifyFreshness(input.affiliationConfirmedAt, input.lastExternalSyncAt);

  const unconfirmedFields: string[] = [];
  if (availabilityFreshness === "unknown_freshness" || availabilityFreshness === "older_information") {
    unconfirmedFields.push("availability");
  }
  if (affiliationFreshness === "unknown_freshness" || affiliationFreshness === "older_information") {
    unconfirmedFields.push("affiliation");
  }

  const score = Math.round((completedFields.length / checks.length) * 100);
  return {
    profileType: input.profileType,
    score,
    completedFields,
    missingFields,
    unconfirmedFields,
    availabilityFreshness,
    affiliationFreshness,
  };
}

export type EntityResolutionDecision = {
  action: "confirmed_match" | "flag_for_review" | "keep_separate";
  linkStatus: "confirmed" | "suggested" | "ambiguous";
  confidence: number;
  matchedBy: string;
  reason: string;
};

export function resolveEntityConservatively(
  incoming: {
    name: string;
    orcid?: string | null;
    openalexId?: string | null;
    institutionName?: string | null;
    email?: string | null;
    sharedPublicationDoi?: string | null;
  },
  existing: {
    name: string;
    orcid?: string | null;
    openalexId?: string | null;
    institutionName?: string | null;
    email?: string | null;
  }
): EntityResolutionDecision {
  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

  if (norm(incoming.orcid) && norm(incoming.orcid) === norm(existing.orcid)) {
    return {
      action: "confirmed_match",
      linkStatus: "confirmed",
      confidence: 0.98,
      matchedBy: "orcid",
      reason: "Exact ORCID identifier match.",
    };
  }

  if (norm(incoming.openalexId) && norm(incoming.openalexId) === norm(existing.openalexId)) {
    return {
      action: "confirmed_match",
      linkStatus: "confirmed",
      confidence: 0.96,
      matchedBy: "openalex_id",
      reason: "Exact OpenAlex author identifier match.",
    };
  }

  const sameName = norm(incoming.name) && norm(incoming.name) === norm(existing.name);
  const sameInst =
    norm(incoming.institutionName) && norm(incoming.institutionName) === norm(existing.institutionName);

  if (sameName && (sameInst || Boolean(norm(incoming.sharedPublicationDoi)))) {
    return {
      action: "flag_for_review",
      linkStatus: "suggested",
      confidence: 0.72,
      matchedBy: sameInst ? "name_and_institution" : "name_and_publication",
      reason: "Name plus institution or publication overlap detected; requires human confirmation before merging.",
    };
  }

  return {
    action: "keep_separate",
    linkStatus: "ambiguous",
    confidence: sameName ? 0.35 : 0.05,
    matchedBy: sameName ? "name_only" : "none",
    reason: sameName
      ? "Name-only similarity is insufficient for automatic merging; keeping records separate."
      : "No reliable shared identifier or corroborating evidence.",
  };
}

export function extractProfileMatchKeywords(terms: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of terms) {
    if (!raw) continue;
    for (const tok of raw.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/)) {
      if (tok.length >= 4 && !STOPWORDS_PROFILE.has(tok) && !seen.has(tok)) {
        seen.add(tok);
        out.push(tok);
      }
    }
  }
  return out.slice(0, 8);
}

const STOPWORDS_PROFILE = new Set([
  "research", "studies", "science", "engineering", "technology", "management",
  "development", "analysis", "system", "systems", "applied", "general", "with", "from",
]);

export type ProvenanceTier = "demonstration_seed" | "verified_external" | "user_submitted";

export function isSyntheticDoi(doi?: string | null): boolean {
  return Boolean(doi && /^10\.1016\/j\.nexus\.\d{4}\.\d+$/i.test(doi.trim()));
}

export function classifyProvenanceTier(params: {
  email?: string | null;
  orcid?: string | null;
  isSeedDoi?: boolean;
  fieldProvenanceStatus?: string | null;
}): ProvenanceTier {
  if (
    params.isSeedDoi ||
    params.fieldProvenanceStatus === "demonstration_seed" ||
    params.email?.includes("@example.com") ||
    params.email?.includes("@nexusmatch.dev") ||
    params.email?.endsWith(".nexus.local")
  ) {
    return "demonstration_seed";
  }
  if (
    params.fieldProvenanceStatus === "independently_verified" ||
    params.fieldProvenanceStatus === "externally_sourced" ||
    (params.orcid && /^\d{4}-\d{4}-\d{4}-[\dX]{4}$/.test(params.orcid.trim()))
  ) {
    return "verified_external";
  }
  return "user_submitted";
}

