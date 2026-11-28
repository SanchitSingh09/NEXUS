import { test, expect } from "@playwright/test";

const PUBLIC_ROUTES = [
  "/",
  "/domains",
  "/problems",
  "/researchers",
  "/experts",
  "/auth/login",
  "/auth/signup",
  "/auth/forgot-password",
  "/api/docs",
];

test.describe("Smoke & Responsive Checks", () => {
  for (const route of PUBLIC_ROUTES) {
    test(`renders ${route} without console or network errors`, async ({ page }) => {
      const consoleErrors: string[] = [];
      const failedRequests: string[] = [];

      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      page.on("requestfailed", (req) => {
        failedRequests.push(`${req.method()} ${req.url()}`);
      });

      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator("body")).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(failedRequests).toEqual([]);
    });
  }

  for (const width of [360, 768, 1280]) {
    test(`landing & problems pages have no horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ["/", "/problems"]) {
        await page.goto(path, { waitUntil: "networkidle" });
        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        );
        expect(hasOverflow).toBe(false);
      }
    });
  }
});
