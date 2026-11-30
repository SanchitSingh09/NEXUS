import {
  classifyFreshness,
  classifyProvenanceTier,
  evaluateExpertiseSupport,
  evaluateProfileCompleteness,
  isSyntheticDoi,
  resolveEntityConservatively,
} from "@/lib/research/profile-foundation";

describe("Phase 1: Profile Completeness, Freshness, Expertise Evidence & Entity Resolution", () => {
  it("distinguishes freshness states without assuming imported records are current", () => {
    const now = new Date("2026-11-30T00:00:00Z");
    expect(classifyFreshness(new Date("2026-10-15T00:00:00Z"), null, now)).toBe("recently_confirmed");
    expect(classifyFreshness(null, new Date("2026-09-01T00:00:00Z"), now)).toBe("externally_updated");
    expect(classifyFreshness(new Date("2025-01-01T00:00:00Z"), null, now)).toBe("older_information");
    expect(classifyFreshness(null, null, now)).toBe("unknown_freshness");
  });

  it("evaluates expertise support honestly without promoting self-declared or synthetic claims", () => {
    const syntheticOnly = evaluateExpertiseSupport([
      { evidenceType: "publication", evidenceId: "p1", sourceProvider: "seed", isSynthetic: true },
    ]);
    expect(syntheticOnly.supportLevel).toBe("insufficient_evidence");

    const selfDeclared = evaluateExpertiseSupport([
      { evidenceType: "user_statement", evidenceId: "u1", sourceProvider: "user_submitted" },
    ]);
    expect(selfDeclared.supportLevel).toBe("self_declared");

    const pubSupported = evaluateExpertiseSupport([
      { evidenceType: "publication", evidenceId: "p2", sourceProvider: "openalex" },
    ]);
    expect(pubSupported.supportLevel).toBe("publication_supported");

    const multiSource = evaluateExpertiseSupport([
      { evidenceType: "publication", evidenceId: "p2", sourceProvider: "openalex" },
      { evidenceType: "project", evidenceId: "pr1", sourceProvider: "user_submitted" },
    ]);
    expect(multiSource.supportLevel).toBe("multi_source_supported");
  });

  it("evaluates industry expert completeness without penalizing absence of academic publications", () => {
    const report = evaluateProfileCompleteness({
      profileType: "expert",
      bio: "Principal transit accessibility engineer with 12 years leading municipal bus-fleet retrofits.",
      institutionId: "inst-1",
      titleOrJobTitle: "Principal Accessibility Engineer",
      skillsCount: 5,
      projectsOrWorkHistoryCount: 3,
      availabilityConfirmedAt: new Date().toISOString(),
      affiliationConfirmedAt: new Date().toISOString(),
    });
    expect(report.score).toBe(100);
    expect(report.missingFields).toEqual([]);
    expect(report.availabilityFreshness).toBe("recently_confirmed");
  });

  it("resolves entities conservatively and blocks name-only automatic merges", () => {
    const exactOrcid = resolveEntityConservatively(
      { name: "A. Sharma", orcid: "0000-0002-1825-0097" },
      { name: "Aditya Sharma", orcid: "0000-0002-1825-0097" }
    );
    expect(exactOrcid.action).toBe("confirmed_match");
    expect(exactOrcid.linkStatus).toBe("confirmed");

    const nameAndInst = resolveEntityConservatively(
      { name: "Chen Jing", institutionName: "Tsinghua University" },
      { name: "Chen Jing", institutionName: "Tsinghua University" }
    );
    expect(nameAndInst.action).toBe("flag_for_review");
    expect(nameAndInst.linkStatus).toBe("suggested");

    const nameOnly = resolveEntityConservatively(
      { name: "Chen Jing", institutionName: "University A" },
      { name: "Chen Jing", institutionName: "University B" }
    );
    expect(nameOnly.action).toBe("keep_separate");
    expect(nameOnly.linkStatus).toBe("ambiguous");
  });

  it("identifies synthetic demonstration DOIs and classifies provenance tiers accurately", () => {
    expect(isSyntheticDoi("10.1016/j.nexus.2024.1001")).toBe(true);
    expect(isSyntheticDoi("10.1038/s41586-023-06747-5")).toBe(false);
    expect(isSyntheticDoi(null)).toBe(false);

    // Seed email
    expect(classifyProvenanceTier({ email: "researcher.aditya@example.com" })).toBe("demonstration_seed");
    expect(classifyProvenanceTier({ email: "admin@nexusmatch.dev" })).toBe("demonstration_seed");
    expect(classifyProvenanceTier({ email: "expert@domain.nexus.local" })).toBe("demonstration_seed");

    // Synthetic DOI
    expect(classifyProvenanceTier({ email: "real.user@university.edu", isSeedDoi: true })).toBe("demonstration_seed");

    // Verified external
    expect(
      classifyProvenanceTier({
        email: "real.user@university.edu",
        orcid: "0000-0002-1825-0097",
      })
    ).toBe("verified_external");
    expect(
      classifyProvenanceTier({
        email: "real.user@university.edu",
        fieldProvenanceStatus: "independently_verified",
      })
    ).toBe("verified_external");

    // User-submitted
    expect(classifyProvenanceTier({ email: "real.user@university.edu" })).toBe("user_submitted");
  });
});
