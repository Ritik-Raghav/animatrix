import { expect, test } from "@playwright/test";
import { auditDesign, formatFindings } from "./design-audit";
import { useSampleStudio } from "./sample-studio";

test.beforeEach(({ page }) => useSampleStudio(page));

const PAGES = [
  "/",
  "/projects",
  "/queue",
  "/assets",
  "/jobs",
  "/providers",
  "/brand",
  "/settings",
  "/no-such-page",
];

/**
 * The rendered design audit on every page, in both themes: no gradients, glows, glass, blurred
 * shadows, all-caps, pills, emoji, off-token colours or off-system fonts (DESIGN.md section 14).
 */
for (const path of PAGES) {
  for (const scheme of ["dark", "light"] as const) {
    test(`design audit: ${path} (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
            .map((a) => a.finished.catch(() => undefined)),
        ).then(() => undefined),
      );
      const errors = (await auditDesign(page)).filter((f) => f.severity === "error");
      expect(errors, `\n${formatFindings(errors)}`).toEqual([]);
    });
  }
}
