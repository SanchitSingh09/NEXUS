import {
  getLanguageDirection,
  getLanguageMeta,
  PRIORITY_CHALLENGE_LANGUAGES,
} from "@/lib/i18n/languages";

describe("Phase 5 Multilingual Language Config & RTL", () => {
  it("includes all 13 priority languages with independent capability flags", () => {
    const codes = PRIORITY_CHALLENGE_LANGUAGES.map((l) => l.code);
    for (const c of ["en", "hi", "pa", "bn", "ta", "te", "mr", "gu", "ur", "kn", "ml", "or", "as"]) {
      expect(codes).toContain(c);
    }
    const ur = getLanguageMeta("ur");
    expect(ur?.dir).toBe("rtl");
    expect(ur?.capabilities.semanticAnalysis).toBe(true);
  });

  it("detects RTL direction for Urdu code and Arabic/Urdu Unicode text", () => {
    expect(getLanguageDirection("ur")).toBe("rtl");
    expect(getLanguageDirection("auto", "ہمارے شہر میں پانی کا مسئلہ ہے")).toBe("rtl");
    expect(getLanguageDirection("hi", "हमारे शहर में पानी की समस्या है")).toBe("ltr");
    expect(getLanguageDirection("en", "Water contamination issue")).toBe("ltr");
  });
});
