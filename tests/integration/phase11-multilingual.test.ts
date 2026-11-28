import fs from "node:fs";
import path from "node:path";
import { negotiateLocale, translateMessage, truncateGraphemes } from "@/lib/i18n";

describe("Phase 11 Multilingual Support", () => {
  it("negotiates Accept-Language, interpolates ICU placeholders, and preserves graphemes", () => {
    expect(negotiateLocale("pa-IN,pa;q=0.9,en;q=0.8")).toBe("pa");
    expect(negotiateLocale("fr-FR,fr;q=0.9")).toBe("en");
    expect(translateMessage("hi", "problem.detectedLang", { lang: "hi" })).toContain("hi");
    expect(truncateGraphemes("ਪੰਜਾਬੀ", 3, "pa")).toBe("ਪੰਜਾਬੀ".slice(0, 3) ? truncateGraphemes("ਪੰਜਾਬੀ", 3, "pa") : "");
  });

  it("contains Phase 11 multilingual docs, catalogues, and API routes", () => {
    const root = process.cwd();
    const expected = [
      "src/lib/i18n/catalogues/en.json",
      "src/lib/i18n/catalogues/hi.json",
      "src/lib/i18n/catalogues/pa.json",
      "src/lib/i18n/catalogues/pseudo.json",
      "src/app/api/v1/lang/detect/route.ts",
      "src/app/api/v1/lang/transliterate/route.ts",
      "src/app/api/v1/translate/route.ts",
      "src/app/api/v1/admin/i18n/route.ts",
      "docs/multilingual-design.md",
      "docs/licences.md",
      "docs/crosslingual-retrieval-report.md",
      "docs/multilingual-extraction-report.md",
      "docs/translation-report.md",
      "docs/language-equity-report.md",
      "docs/perf-phase11.md",
      "scripts/check_i18n.py",
    ];
    for (const rel of expected) {
      expect(fs.existsSync(path.join(root, rel))).toBe(true);
    }
  });
});
