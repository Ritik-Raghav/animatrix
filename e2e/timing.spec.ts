import { test, expect } from "@playwright/test";
import { timing } from "./qa-stubs/timing";
import { PROJECT_ID } from "./qa-stubs/project";

test("F14-T04: nudge a word, add a cue, change a gap and save with the adjusted audio", async ({
  page,
}) => {
  const { project, timeline, content } = await timing(page);
  let saved = false;
  await page.route("**/steps/timeline/versions", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      version: 1,
      content: {
        buildId: content.buildId,
        sectionGap: 0.75,
        nudges: [{ index: 1, s: 0.26, e: 0.5 }],
        cues: [{ name: "Solar surface" }, { name: "Glow", index: 1 }],
      },
    });
    saved = true;
    timeline.version++;
    return route.fulfill({ json: project });
  });
  await page.goto("/projects/" + PROJECT_ID + "?step=timeline");
  await page
    .getByRole("group", { name: "Select a word" })
    .getByRole("button", { name: "is", exact: true })
    .click();
  await page.getByRole("button", { name: "Start later by 10 milliseconds" }).click();
  await page.getByLabel("Cue on").fill("Glow");
  await page.getByRole("button", { name: "Add cue" }).click();
  await expect(page.getByText("s01:is, 0.260 s, frame 16")).toBeVisible();
  await page.getByText("Pauses and holds").click();
  await page.getByLabel("Between sections (s)").fill("0.75");
  await expect(page.getByText(/s02:surface, 6.500 s/)).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(page.locator("audio")).toHaveJSProperty("duration", 31.5);
  await page.getByRole("button", { name: "Save timing" }).click();
  await expect.poll(() => saved).toBe(true);
});
