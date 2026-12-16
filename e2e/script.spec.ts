import { expect, test } from "@playwright/test";
import { opening, setup, scriptProject } from "./qa-stubs/script";
import { PROJECT_ID } from "./qa-stubs/project";

const path = "/projects/" + PROJECT_ID + "?step=script";
test("F12-T06: findings jump to the line and update while typing", async ({ page }) => {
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
  const issue = page.getByRole("button", { name: /Write numbers as spoken/ });
  await issue.click();
  const line = page.getByRole("textbox", { name: "Narration line 4" });
  await expect(line).toBeFocused();
  const fixed = (await line.inputValue()).replace("15", "fifteen");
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
