import { expect, test } from "@playwright/test";
import { opening, setup, scriptProject } from "./qa-stubs/script";
import { PROJECT_ID } from "./qa-stubs/project";

const path = "/projects/" + PROJECT_ID + "?step=script";
test("F12-T06: script_lint findings jump to the line and update while typing", async ({ page }) => {
  const project = scriptProject();
  await setup(page, project);
  await page.route("**/steps/script/versions", (r) => {
    const step = project.steps[4]!;
    Object.assign(step.current!, {
      content: r.request().postDataJSON().content,
      n: 2,
      createdBy: "user",
    });
    step.version++;
    return r.fulfill({ json: project });
  });
  await page.goto(path);
  await page.getByRole("button", { name: "Review checks" }).click();
  // script_lint's BARE-NUMBER: a big number needs a human-scale comparison.
  const issue = page.getByRole("button", { name: /'15 million' with no comparison/ });
  await issue.click();
  const line = page.getByRole("textbox", { name: "Narration line 4" });
  await expect(line).toBeFocused();
  const fixed = (await line.inputValue()).replace(
    "Celsius.",
    "Celsius, hotter than anything on Earth.",
  );
  await line.fill(fixed);
  await expect(issue).toHaveCount(0);
  await page.getByRole("button", { name: "Save script" }).click();
  await expect(page.getByRole("button", { name: fixed })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve and lock" })).toBeEnabled();
});

test("F12-T07: reject a proposed rewrite and preserve the original", async ({ page }) => {
  await setup(page, scriptProject());
  const id = crypto.randomUUID();
  await page.route("**/script/rewrite", (r) => {
    expect(r.request().postDataJSON()).toEqual({ action: "tighten", text: opening });
    return r.fulfill({ json: { jobId: id } });
  });
  const proposal = "Where is the Sun hottest?";
  await page.route("**/api/v1/jobs/" + id, (r) =>
    r.fulfill({
      json: {
        id,
        kind: "script_rewrite",
        state: "succeeded",
        createdAt: new Date().toISOString(),
        startedAt: null,
        finishedAt: null,
        error: null,
        result: { text: proposal },
      },
    }),
  );
  await page.goto(path);
  await page.getByRole("button", { name: opening }).click();
  await page.getByRole("button", { name: "Tighten" }).click();
  await expect(page.locator("ins")).toHaveText(proposal);
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByRole("textbox", { name: "Narration line 1" })).toHaveValue(opening);
  await expect(page.getByRole("button", { name: "Save script" })).toHaveCount(0);
});

test("F12: approve and lock while the checks still show errors and warnings", async ({ page }) => {
  const project = scriptProject();
  // As an explainer, the short sample breaks the 10–14 minute rule.
  project.brief.format = "explainer";
  let body: unknown = null;
  await setup(page, project);
  await page.route("**/steps/script/approve", (r) => {
    body = r.request().postDataJSON();
    Object.assign(project.steps[4]!, { state: "locked", version: project.steps[4]!.version + 1 });
    return r.fulfill({ json: project });
  });
  await page.goto(path);
  const summary = page.getByRole("button", { name: /\d+ errors?, \d+ warnings?/ });
  await expect(summary).toHaveText(/^[1-9]\d* errors?/);
  await summary.click();
  await expect(page.getByText(/Neither stops you approving/)).toBeVisible();
  // The creator decides, as in the video-studio flow: no reasons, no block.
  await page.getByRole("button", { name: "Approve and lock" }).click();
  await expect(page.getByRole("button", { name: "Remove script lock" })).toBeVisible();
  expect(body).toEqual({ version: 2 });
});
