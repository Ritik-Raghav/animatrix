import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { useSampleStudio } from "./sample-studio";

test.beforeEach(({ page }) => useSampleStudio(page));

/** Waits for every finite animation (page and card fade-ins) so axe measures final colours. */
async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ).then(() => undefined),
  );
}

const PAGES = ["/", "/projects", "/queue", "/assets", "/jobs", "/providers", "/brand", "/settings"];

test.describe("app shell", () => {
  test("Home shows the composer, the reel and live service status", async ({ page, isMobile }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: "What's the next video about?" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "In production" })).toBeVisible();
    if (isMobile) await page.getByRole("button", { name: "Open navigation" }).click();
    // API, database and Redis must be up; the status line reflects the whole system.
    await expect(
      page.getByRole("button", {
        name: /System status: (All services running|Some services need attention)/,
      }),
    ).toBeVisible();
  });

  for (const path of PAGES) {
    for (const scheme of ["light", "dark"] as const) {
      test(`F28-T01: ${path} has no serious accessibility issues (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await settle(page);
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        const serious = results.violations.filter(
          (v) => v.impact === "serious" || v.impact === "critical",
        );
        expect(
          serious,
          JSON.stringify(
            serious.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
            null,
            2,
          ),
        ).toEqual([]);
      });
    }
  }

  test("F28-T04: no horizontal scroll on any page", async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });

  test("unknown routes show a friendly 404", async ({ page }) => {
    await page.goto("/definitely-not-a-page");
    await expect(page.getByRole("heading", { name: "This page doesn't exist" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Home" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("command palette", () => {
  test.skip(({ isMobile }) => isMobile, "keyboard shortcut is a desktop feature");

  test("opens with the shortcut, navigates and changes the theme", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+k");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();

    await page.keyboard.type("settings");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/settings$/);
    await expect(palette).toBeHidden();

    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("paper theme");
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveClass(/light/);

    // The choice survives a reload, applied before first paint.
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/light/);
  });

  test("F28-T02: the shell is usable by keyboard alone", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
  });
});

test.describe("mobile navigation", () => {
  test.skip(({ isMobile }) => !isMobile, "mobile only");

  test("the drawer opens, navigates and closes", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open navigation" }).click();
    const drawer = page.getByRole("dialog", { name: "Navigation" });
    await expect(drawer).toBeVisible();
    await drawer.getByRole("link", { name: "Jobs" }).click();
    await expect(page).toHaveURL(/\/jobs$/);
    await expect(drawer).toBeHidden();
    await expect(page.getByRole("heading", { name: "Jobs", level: 1 })).toBeVisible();
  });
});
