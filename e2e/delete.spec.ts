import { expect, test, type Page } from "@playwright/test";
import stubClips, { CLIP_IDS } from "./qa-stubs/clips";
import stubProject, { PROJECT, PROJECT_ID } from "./qa-stubs/project";
import stubSpeech, { SPEECH_IDS } from "./qa-stubs/speech";

/*
 * Deleting a project, an animation or a speech from its own page: a clear warning that it's
 * permanent, then the files are removed and the toast says how much space came back. The API
 * side (rows and folders really gone) is covered by the integration tests.
 */

/** Answers the DELETE for `path` with `freedBytes` and records that it was called. */
async function answerDelete(page: Page, path: string, freedBytes: number) {
  const calls: string[] = [];
  await page.route(`**${path}`, (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    calls.push(route.request().url());
    return route.fulfill({ json: { freedBytes } });
  });
  return calls;
}

test("Delete a project for good from its page", async ({ page }) => {
  await stubProject(page);
  const calls = await answerDelete(page, `/api/v1/workspaces/current/projects/${PROJECT_ID}`, 465_200_000); // prettier-ignore
  await page.goto(`/projects/${PROJECT_ID}`);

  await page.getByRole("button", { name: "Project options" }).click();
  await page.getByRole("menuitem", { name: "Delete project" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(`Delete ${PROJECT.title}?`);
  await expect(dialog).toContainText("This can’t be undone");
  await expect(dialog).toContainText("removed from this computer");
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(dialog).toBeHidden();
  expect(calls).toHaveLength(0);

  await page.getByRole("button", { name: "Project options" }).click();
  await page.getByRole("menuitem", { name: "Delete project" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByText(`${PROJECT.title} deleted`)).toBeVisible();
  await expect(page.getByText("Freed 465 MB on this computer.")).toBeVisible();
  expect(calls).toHaveLength(1);
});

test("Delete an animation and its videos from its page", async ({ page }) => {
  await stubClips(page);
  const calls = await answerDelete(page, `/api/v1/workspaces/current/clips/${CLIP_IDS.rendered}`, 227_600_000); // prettier-ignore
  await page.goto(`/animation/${CLIP_IDS.rendered}`);

  await page.getByRole("button", { name: "More for this animation" }).click();
  await page.getByRole("menuitem", { name: "Delete animation" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Its preview and renders are removed from this computer.");
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL(/\/animation$/);
  await expect(page.getByText("Freed 228 MB on this computer.")).toBeVisible();
  expect(calls).toHaveLength(1);
});

test("Delete a voiceover and its audio from its page; a failure says so", async ({ page }) => {
  await stubSpeech(page);
  let fail = true;
  await page.route(`**/api/v1/workspaces/current/speech/${SPEECH_IDS.voiced}`, (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    if (fail)
      return route.fulfill({ status: 500, json: { title: "Server error", detail: "Disk is read-only." } }); // prettier-ignore
    return route.fulfill({ json: { freedBytes: 6_500_000 } });
  });
  await page.goto(`/speech/${SPEECH_IDS.voiced}`);

  await page.getByRole("button", { name: "More for this speech" }).click();
  await page.getByRole("menuitem", { name: "Delete speech" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Its audio and takes are removed from this computer.");
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByText("It wasn’t deleted")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/speech/${SPEECH_IDS.voiced}$`));

  fail = false;
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL(/\/speech$/);
  await expect(page.getByText("Freed 7 MB on this computer.")).toBeVisible();
});
