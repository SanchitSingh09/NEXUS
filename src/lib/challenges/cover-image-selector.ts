import crypto from "node:crypto";
import {
  CURATED_CHALLENGE_IMAGES,
  CURATED_IMAGE_BY_ID,
  FALLBACK_CHALLENGE_IMAGE_ID,
  FALLBACK_CHALLENGE_IMAGE_PATH,
  type CuratedImageAsset,
} from "./image-library";

export type CoverSelectionMethod =
  | "explicit_cover"
  | "associated_public_image"
  | "semantic_curated"
  | "fallback";

export type SelectedCoverImage = {
  assetId: string;
  url: string;
  alt: string;
  title: string;
  selectionMethod: CoverSelectionMethod;
  relevanceScore: number;
  source: string;
  license: string;
  attribution: string;
  contentFingerprint: string;
  isFallback: boolean;
};

export type CoverImageOverrideMetadata = {
  assetId?: string;
  url?: string;
  alt?: string;
  explicitlyApproved?: boolean;
  status?: "active" | "broken" | "removed";
  updatedBy?: string;
  updatedAt?: string;
};

export type PublicAssetCandidate = {
  id: string;
  inputCategory: string;
  mimeType: string;
  mediaMetadata?: Record<string, unknown> | null;
};

export type ChallengeImageInput = {
  id: string;
  title: string;
  description: string;
  visibility?: string | null;
  domainSlug?: string | null;
  domainName?: string | null;
  subdomain?: string | null;
  geography?: string | null;
  stakeholders?: string[] | null;
  structured?: Record<string, unknown> | null;
  publicAssets?: PublicAssetCandidate[] | null;
};

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "across", "their", "have",
  "has", "been", "were", "are", "was", "over", "due", "lack", "high", "poor", "more",
  "than", "also", "such", "many", "some", "most", "only", "very", "much", "need", "needs",
  "challenge", "problem", "people", "communities", "community", "system", "systems", "using",
  "often", "when", "these", "which", "where", "they", "them", "make", "made",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

function isSafeApprovedImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  // Only allow safe local /images/challenges/ paths or /api/v1/submissions/... public image paths
  if (trimmed.startsWith("/images/challenges/") && !trimmed.includes("..")) return true;
  if (trimmed.startsWith("/api/v1/submissions/") && !trimmed.includes("..")) return true;
  return false;
}

export function computeChallengeImageFingerprint(input: ChallengeImageInput): string {
  const coverOverride = (input.structured?.coverImage as CoverImageOverrideMetadata | undefined) ?? null;
  const payload = JSON.stringify({
    title: input.title,
    description: input.description,
    domainSlug: input.domainSlug ?? "",
    subdomain: input.subdomain ?? "",
    coverOverride: coverOverride
      ? {
          assetId: coverOverride.assetId ?? "",
          url: coverOverride.url ?? "",
          status: coverOverride.status ?? "",
          explicitlyApproved: Boolean(coverOverride.explicitlyApproved),
        }
      : null,
  });
  return crypto.createHash("sha256").update(payload).digest("hex").slice(0, 16);
}

function buildAccessibleAltText(input: ChallengeImageInput, asset: CuratedImageAsset): string {
  const cleanTitle = input.title.trim().replace(/\.+$/, "");
  if (asset.assetId === FALLBACK_CHALLENGE_IMAGE_ID) {
    return `${cleanTitle} — ${asset.subjectDescription}`;
  }
  return `${cleanTitle}: ${asset.subjectDescription}`;
}

function extractCentralProblemText(input: ChallengeImageInput): string {
  const s = input.structured ?? {};
  const parts: string[] = [input.title];
  for (const key of ["central_societal_problem", "central_problem", "core_problem", "summary", "problem_statement"]) {
    if (typeof s[key] === "string" && s[key].trim()) {
      parts.push(s[key] as string);
    }
  }
  if (input.subdomain) parts.push(input.subdomain);
  for (const key of ["research_areas", "subdomains", "skills_needed", "keywords"]) {
    const val = s[key];
    if (Array.isArray(val)) {
      parts.push(val.filter((v): v is string => typeof v === "string").join(" "));
    }
  }
  return parts.join(" ").toLowerCase();
}

function scoreAssetForChallenge(
  asset: CuratedImageAsset,
  centralText: string,
  centralTokens: Set<string>,
  supportingText: string,
  supportingTokens: Set<string>,
  domainSlug?: string | null
): number {
  if (asset.assetId === FALLBACK_CHALLENGE_IMAGE_ID) return 0;

  let score = 0;

  // 1. Multi-word concept phrase matches in central problem / title / research areas (strongest signal)
  for (const concept of asset.concepts) {
    const cLow = concept.toLowerCase();
    if (centralText.includes(cLow)) {
      score += 4.5;
    } else if (supportingText.includes(cLow)) {
      score += 2.0;
    }
  }

  // 2. Tag & research area matches (weighted higher for central problem than background description)
  let centralTagHits = 0;
  let supportTagHits = 0;
  for (const tag of asset.tags) {
    const tLow = tag.toLowerCase();
    if (tLow.includes(" ")) {
      if (centralText.includes(tLow)) centralTagHits += 1;
      else if (supportingText.includes(tLow)) supportTagHits += 1;
    } else {
      if (centralTokens.has(tLow)) centralTagHits += 1;
      else if (supportingTokens.has(tLow)) supportTagHits += 1;
    }
  }
  score += Math.min(centralTagHits, 5) * 2.2;
  score += Math.min(supportTagHits, 4) * 0.85;

  // 3. Research area token overlap
  const areaTokens = new Set(tokenize(asset.researchAreas.join(" ")));
  let areaOverlap = 0;
  for (const tok of areaTokens) {
    if (centralTokens.has(tok)) areaOverlap += 1;
  }
  score += Math.min(areaOverlap, 4) * 1.4;

  // 4. Gentle domain affinity tie-breaker (never overrides strong central subject mismatch)
  if (domainSlug && asset.domains.includes(domainSlug)) {
    score += 1.25;
  }

  return Number(score.toFixed(3));
}

export function selectChallengeCoverImage(input: ChallengeImageInput): SelectedCoverImage {
  const fingerprint = computeChallengeImageFingerprint(input);

  // Priority 1: Explicit approved cover image override on Problem.structured.coverImage
  const override = input.structured?.coverImage as CoverImageOverrideMetadata | undefined;
  if (override && override.status !== "removed" && override.status !== "broken" && override.explicitlyApproved) {
    if (override.assetId && CURATED_IMAGE_BY_ID.has(override.assetId)) {
      const asset = CURATED_IMAGE_BY_ID.get(override.assetId)!;
      return {
        assetId: asset.assetId,
        url: asset.path,
        alt: override.alt?.trim() || buildAccessibleAltText(input, asset),
        title: asset.title,
        selectionMethod: "explicit_cover",
        relevanceScore: 100,
        source: asset.source,
        license: asset.license,
        attribution: asset.attribution,
        contentFingerprint: fingerprint,
        isFallback: asset.assetId === FALLBACK_CHALLENGE_IMAGE_ID,
      };
    }
    if (override.url && isSafeApprovedImageUrl(override.url)) {
      return {
        assetId: "custom-cover",
        url: override.url,
        alt: override.alt?.trim() || `${input.title} — Cover image`,
        title: "Submitter Cover Image",
        selectionMethod: "explicit_cover",
        relevanceScore: 100,
        source: "Challenge Submitter",
        license: "Submitter Approved",
        attribution: "Provided by challenge submitter",
        contentFingerprint: fingerprint,
        isFallback: false,
      };
    }
  }

  // Priority 2: Existing associated public image (ONLY if challenge is public AND asset is explicitly marked isPublicCover)
  if (input.visibility === "public" && Array.isArray(input.publicAssets)) {
    const publicCover = input.publicAssets.find(
      (a) =>
        a.inputCategory === "image" &&
        a.mimeType.startsWith("image/") &&
        a.mediaMetadata?.isPublicCover === true
    );
    if (publicCover) {
      const assetUrl = `/api/v1/submissions/${input.id}/assets/${publicCover.id}?inline=1`;
      return {
        assetId: publicCover.id,
        url: assetUrl,
        alt: `${input.title} — Public challenge cover image`,
        title: "Associated Public Image",
        selectionMethod: "associated_public_image",
        relevanceScore: 95,
        source: "Public Submission Asset",
        license: "Submitter Approved",
        attribution: "Uploaded with challenge",
        contentFingerprint: fingerprint,
        isFallback: false,
      };
    }
  }

  // Priority 3: Content-aware semantic & multi-signal curated library match
  const centralText = extractCentralProblemText(input);
  const centralTokens = new Set(tokenize(centralText));
  const supportingText = [
    input.description,
    (input.stakeholders ?? []).join(" "),
    input.geography ?? "",
  ]
    .join(" ")
    .toLowerCase();
  const supportingTokens = new Set(tokenize(supportingText));

  let bestAsset: CuratedImageAsset | null = null;
  let bestScore = 0;

  for (const asset of CURATED_CHALLENGE_IMAGES) {
    if (asset.assetId === FALLBACK_CHALLENGE_IMAGE_ID) continue;
    const score = scoreAssetForChallenge(
      asset,
      centralText,
      centralTokens,
      supportingText,
      supportingTokens,
      input.domainSlug
    );
    if (score > bestScore) {
      bestScore = score;
      bestAsset = asset;
    }
  }

  // Require meaningful subject relevance (>= 2.5) so we don't force an unrelated photo
  if (bestAsset && bestScore >= 2.5) {
    return {
      assetId: bestAsset.assetId,
      url: bestAsset.path,
      alt: buildAccessibleAltText(input, bestAsset),
      title: bestAsset.title,
      selectionMethod: "semantic_curated",
      relevanceScore: bestScore,
      source: bestAsset.source,
      license: bestAsset.license,
      attribution: bestAsset.attribution,
      contentFingerprint: fingerprint,
      isFallback: false,
    };
  }

  // Priority 4: Safe, theme-matched contextual fallback
  const fallbackAsset = CURATED_IMAGE_BY_ID.get(FALLBACK_CHALLENGE_IMAGE_ID)!;
  return {
    assetId: FALLBACK_CHALLENGE_IMAGE_ID,
    url: FALLBACK_CHALLENGE_IMAGE_PATH,
    alt: buildAccessibleAltText(input, fallbackAsset),
    title: fallbackAsset.title,
    selectionMethod: "fallback",
    relevanceScore: bestScore,
    source: fallbackAsset.source,
    license: fallbackAsset.license,
    attribution: fallbackAsset.attribution,
    contentFingerprint: fingerprint,
    isFallback: true,
  };
}
