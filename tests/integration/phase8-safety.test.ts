import fs from "node:fs";
import path from "node:path";

describe("Phase 8 Safety, Explainability, and Responsible AI", () => {
  it("exposes all Phase 8 API routes and UI components", () => {
    const root = process.cwd();
    const expectedFiles = [
      "src/app/api/v1/reports/route.ts",
      "src/app/api/v1/contests/route.ts",
      "src/app/api/v1/admin/moderation/route.ts",
      "src/app/api/v1/admin/safety/route.ts",
      "src/app/api/v1/matches/[id]/why/route.ts",
      "src/components/safety/WhyMatchedDrawer.tsx",
      "src/components/safety/ReportContestModal.tsx",
      "src/components/safety/AdminQualitySafetyPanel.tsx",
      "src/app/ai-transparency/page.tsx",
      "docs/responsible-ai.md",
      "docs/evaluation-report.md",
      "docs/fairness-report.md",
      "docs/perf-phase8.md",
      "docs/check_claims.py",
      ".github/workflows/ci.yml",
    ];
    for (const rel of expectedFiles) {
      expect(fs.existsSync(path.join(root, rel))).toBe(true);
    }
  });
});
