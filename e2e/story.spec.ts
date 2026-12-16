import { expect, test } from "@playwright/test";
import { base, hooks, storyProject } from "./qa-stubs/story";
import { PROJECT_ID } from "./qa-stubs/project";

test("F10-T03: select a hook and carry it to the first beat", async ({ page }) => {
  const project = storyProject();
  const opening = project.steps[2]!;
  const sheet = project.steps[3]!;
  const saved = sheet.current;
  Object.assign(sheet, { state: "blocked", current: null });
  await base(page, project);
  const path = "**/api/v1/workspaces/current/projects/" + PROJECT_ID + "/steps/";
  await page.route(path + "hooks/approve", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ choice: 1 });
    Object.assign(opening, { state: "approved", version: 3 });
    Object.assign(opening.current!, { choice: 1 });
    Object.assign(sheet, { state: "ready" });
    return route.fulfill({ json: project });
  });
  await page.route(path + "beats/run", (route) => {
    Object.assign(sheet, { state: "awaiting_review", current: saved, version: 3 });
    return route.fulfill({ json: { jobId: "run", project } });
  });
  await page.goto("/projects/" + PROJECT_ID + "?step=hooks");
  await page.getByRole("radio").nth(1).check();
  await page.getByRole("button", { name: "Use this hook" }).click();
  await page.getByRole("button", { name: "Go to Beat sheet" }).click();
  await page.getByRole("button", { name: "Write beat sheet" }).click();
  await expect(
    page.getByRole("list", { name: "Story beats" }).getByRole("listitem").first(),
  ).toContainText(hooks[1]!.opening);
});

test("F11-T03: reorder, split and merge without losing time", async ({ page, isMobile }) => {
  const project = storyProject();
  await base(page, project);
  const sheet = project.steps[3]!;
  await page.route("**/steps/beats/versions", (route) => {
    Object.assign(sheet.current!, route.request().postDataJSON(), { n: 2, createdBy: "user" });
    sheet.version++;
    return route.fulfill({ json: project });
  });
  await page.goto("/projects/" + PROJECT_ID + "?step=beats");
  const rows = page.getByRole("list", { name: "Story beats" }).getByRole("listitem");
  const seed = page.getByRole("button", { name: "Move beat 2", exact: true });
  await expect(rows.nth(1)).toContainText("What holds");
  await seed.press("ArrowDown");
  await expect(rows.nth(1)).toContainText("What keeps");
  await expect(rows.nth(2)).toContainText("0:45");
  if (!isMobile) {
    await seed.dragTo(rows.nth(2));
    await expect(rows.nth(1)).toContainText("What holds");
  }
  await rows.nth(1).getByRole("button", { name: /What/ }).click();
  await page.getByRole("button", { name: "Split beat" }).click();
  await expect(rows).toHaveCount(10);
  await rows.nth(1).getByRole("button", { name: /What/ }).click();
  await page.getByRole("button", { name: "Merge with next" }).click();
  await expect(rows).toHaveCount(9);
  await expect(page.getByText("11:00", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save beats" }).click();
  await expect(page.getByRole("button", { name: "Approve beat sheet" })).toBeVisible();
});
