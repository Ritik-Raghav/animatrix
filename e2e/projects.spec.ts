import { expect, test } from "@playwright/test";
import { useSampleStudio } from "./sample-studio";

test.beforeEach(({ page }) => useSampleStudio(page));

test("F28-T07: both asset library URLs load", async ({ page }) => {
  for (const path of ["/assets", "/assets/"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("F06-T07: filter projects and preview decisions by keyboard", async ({ page }) => {
  await page.goto("/projects");
  await page.getByLabel("Project status").selectOption("waiting");
  await expect(page.getByText("2 projects", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Light Never Ages" }).press("Enter");
  await expect(page.getByText("Approve the three Shorts scripts")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search projects" }).fill("tunnel");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("4 projects", { exact: true })).toBeVisible();
});
