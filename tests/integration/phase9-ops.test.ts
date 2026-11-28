import fs from "node:fs";
import path from "node:path";

describe("Phase 9 Deployment, Reliability, and Operations", () => {
  it("contains all Phase 9 infrastructure, ops routes, UI, and reports", () => {
    const root = process.cwd();
    const expected = [
      "Dockerfile",
      "ai-service/Dockerfile",
      "docker-compose.yml",
      "Makefile",
      "infra/Caddyfile",
      "infra/prometheus.yml",
      "infra/alerts.yml",
      "infra/grafana/dashboards/nexus-overview.json",
      "src/app/api/v1/metrics/route.ts",
      "src/app/api/v1/admin/ops/route.ts",
      "src/components/ops/AdminOperationsPanel.tsx",
      "src/components/ops/DegradationBanner.tsx",
      "src/app/status/page.tsx",
      "docs/slo.md",
      "docs/load-report.md",
      "docs/chaos-report.md",
      "docs/serving-report.md",
      "docs/dr-report.md",
      "docs/capacity-plan.md",
      "docs/architecture-deployment.md",
      "scripts/backup.sh",
      "scripts/restore.sh",
    ];
    for (const rel of expected) {
      expect(fs.existsSync(path.join(root, rel))).toBe(true);
    }
  });
});
