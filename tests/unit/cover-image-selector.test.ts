import fs from "node:fs";
import path from "node:path";
import { CURATED_CHALLENGE_IMAGES, FALLBACK_CHALLENGE_IMAGE_ID } from "@/lib/challenges/image-library";
import { selectChallengeCoverImage } from "@/lib/challenges/cover-image-selector";

describe("Challenge Cover Image Library & Semantic Selector", () => {
  it("all curated SVG assets exist in public/ and carry CC0 license metadata", () => {
    expect(CURATED_CHALLENGE_IMAGES.length).toBeGreaterThanOrEqual(20);
    for (const asset of CURATED_CHALLENGE_IMAGES) {
      const diskPath = path.join(process.cwd(), "public", asset.path);
      expect(fs.existsSync(diskPath)).toBe(true);
      expect(asset.license).toBe("CC0-1.0");
      expect(asset.attribution.length).toBeGreaterThan(5);
      expect(asset.subjectDescription.length).toBeGreaterThan(10);
    }
  });

  it("prioritizes explicit approved cover image and rejects unsafe or removed overrides", () => {
    const approved = selectChallengeCoverImage({
      id: "prob-1",
      title: "Any Challenge",
      description: "Testing explicit curated override.",
      structured: {
        coverImage: {
          assetId: "solar-microgrid",
          explicitlyApproved: true,
          status: "active",
        },
      },
    });
    expect(approved.selectionMethod).toBe("explicit_cover");
    expect(approved.assetId).toBe("solar-microgrid");

    const unsafeUrl = selectChallengeCoverImage({
      id: "prob-2",
      title: "Unsafe URL Challenge",
      description: "Should reject arbitrary external or traversal URLs.",
      structured: {
        coverImage: {
          url: "https://evil.example.com/tracker.png",
          explicitlyApproved: true,
          status: "active",
        },
      },
    });
    expect(unsafeUrl.selectionMethod).not.toBe("explicit_cover");
  });

  it("never exposes private attachments or private challenge images as cover images", () => {
    const privateChallenge = selectChallengeCoverImage({
      id: "prob-priv",
      title: "Rural Fluoride Monitoring",
      description: "Fluoride contamination in rural handpumps.",
      visibility: "private",
      publicAssets: [
        {
          id: "asset-handwriting",
          inputCategory: "image",
          mimeType: "image/jpeg",
          mediaMetadata: { isPublicCover: true },
        },
      ],
    });
    expect(privateChallenge.selectionMethod).not.toBe("associated_public_image");

    const publicNonCover = selectChallengeCoverImage({
      id: "prob-pub-notes",
      title: "Rural Fluoride Monitoring",
      description: "Fluoride contamination in rural handpumps.",
      visibility: "public",
      publicAssets: [
        {
          id: "asset-notes",
          inputCategory: "image",
          mimeType: "image/jpeg",
          mediaMetadata: { isPublicCover: false },
        },
      ],
    });
    expect(publicNonCover.selectionMethod).toBe("semantic_curated");
    expect(publicNonCover.assetId).toBe("groundwater-filtration");
  });

  it("selects distinct topic-specific images within the same broad domain based on central subject", () => {
    const groundwater = selectChallengeCoverImage({
      id: "w1",
      title: "Fluoride and Arsenic Contamination in Rural Handpumps",
      description: "Testing rural borewells and aquifer water quality across villages.",
      domainSlug: "clean-water-sanitation",
    });
    const wastewater = selectChallengeCoverImage({
      id: "w2",
      title: "Textile Dyeing Industrial Effluent Remediation",
      description: "Membrane filtration and zero liquid discharge for river basin wastewater treatment.",
      domainSlug: "clean-water-sanitation",
    });

    expect(groundwater.assetId).toBe("groundwater-filtration");
    expect(wastewater.assetId).toBe("wastewater-remediation");
    expect(groundwater.assetId).not.toBe(wastewater.assetId);
  });

  it("prioritizes central problem over incidental background keywords and stays deterministic", () => {
    const aiPrivacyInHealth = selectChallengeCoverImage({
      id: "ai-priv",
      title: "Zero-Knowledge Cryptographic Auditability for Federated Learning",
      description: "While hospital clinics are one possible setting, the core challenge is algorithmic accountability, encryption, and data privacy protection.",
      domainSlug: "digital-inclusion",
      structured: {
        central_societal_problem: "Data privacy protection and cryptographic auditability in AI governance",
      },
    });
    expect(aiPrivacyInHealth.assetId).toBe("cybersecurity-ai-governance");

    const repeat = selectChallengeCoverImage({
      id: "ai-priv",
      title: "Zero-Knowledge Cryptographic Auditability for Federated Learning",
      description: "While hospital clinics are one possible setting, the core challenge is algorithmic accountability, encryption, and data privacy protection.",
      domainSlug: "digital-inclusion",
      structured: {
        central_societal_problem: "Data privacy protection and cryptographic auditability in AI governance",
      },
    });
    expect(repeat.assetId).toBe(aiPrivacyInHealth.assetId);
    expect(repeat.contentFingerprint).toBe(aiPrivacyInHealth.contentFingerprint);
  });

  it("falls back cleanly when no specific curated topic clears the relevance threshold", () => {
    const unmapped = selectChallengeCoverImage({
      id: "unmapped-1",
      title: "Abstract Theoretical Inquiry",
      description: "Exploring general philosophical questions without a specific technical sector.",
    });
    expect(unmapped.selectionMethod).toBe("fallback");
    expect(unmapped.assetId).toBe(FALLBACK_CHALLENGE_IMAGE_ID);
    expect(unmapped.isFallback).toBe(true);
  });
});
