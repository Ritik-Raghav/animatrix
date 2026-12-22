import { expect, test } from "@playwright/test";
import stub, { PROJECT_ID } from "./qa-stubs/project";
import { researchProject } from "./qa-stubs/research";
test("F09-T06: one click searches on Claude Code or the last selected Codex account", async ({
  page,
}) => {
  await stub(page);
  const project = researchProject();
  Object.assign(project.steps[1]!, { state: "ready", current: null });
  const path = "**/api/v1/workspaces/current/projects/" + PROJECT_ID;
  await page.route(path, (r) => r.fulfill({ json: project }));
  const calls: unknown[] = [];
  await page.route(path + "/steps/research/run", (r) => {
    calls.push(r.request().postDataJSON());
    return r.fulfill({ json: { jobId: "run", project } });
  });
  await page.goto("/projects/" + PROJECT_ID + "?step=research");
  const auto = page.getByRole("button", { name: "Auto research" });
  await auto.click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]).toMatchObject({
    research: { search: true, autoProvider: "claudeCode", urls: [], pdfs: [] },
  });
  const account = page.getByLabel("Auto research account");
  await account.selectOption("codex");
  await page.reload();
  await expect(account).toHaveValue("codex");
  await page.getByLabel("Source links").fill("https://example.org/article");
  await auto.click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]).toMatchObject({
    research: { search: true, autoProvider: "codex", urls: ["https://example.org/article"] },
  });
});
test("F09-T05: draft with both source types, edit a fact, verify and approve", async ({ page }) => {
  await stub(page);
  const project = researchProject();
  const step = project.steps[1]!;
  const current = step.current!;
  Object.assign(step, { state: "ready", current: null });
  const path = "**/api/v1/workspaces/current/projects/" + PROJECT_ID;
  await page.route(path, (r) => r.fulfill({ json: project }));
  await page.route(path + "/steps/research/run", (r) => {
    expect(r.request().postDataJSON()).toMatchObject({
      research: { search: true, urls: ["https://science.nasa.gov/"] },
    });
    Object.assign(step, { state: "awaiting_review", current, version: 3 });
    return r.fulfill({ json: { jobId: "run", project } });
  });
  await page.route(path + "/steps/research/versions", (r) => {
    const body: unknown = r.request().postDataJSON();
    expect(body).toMatchObject({
      version: 3,
      content: {
        facts: expect.arrayContaining([
          expect.objectContaining({
            verifiedBy: "user",
            source: "https://example.org/core",
            claim: "The core is hot.",
          }),
        ]),
      },
    });
    Object.assign(current, body, { n: 2, createdBy: "user" });
    Object.assign(step, { version: 4 });
    return r.fulfill({ json: project });
  });
  await page.route(path + "/steps/research/approve", (r) => {
    Object.assign(step, { state: "approved", version: 5 });
    return r.fulfill({ json: project });
  });
  await page.goto("/projects/" + PROJECT_ID + "?step=research");
  await page.getByLabel("Source links").fill("https://science.nasa.gov/");
  await page.getByLabel(/Search the web/).check();
  await page.getByRole("button", { name: "Draft research" }).click();
  await expect(page.getByText("12:00")).toBeVisible();
  await page.getByRole("button", { name: "Edit fact" }).first().click();
  await page.getByRole("textbox", { name: "Claim", exact: true }).fill("The core is hot.");
  await page.getByLabel("Source URL").fill("https://example.org/core");
  await page.getByLabel("I verified this fact").check();
  await page.getByRole("button", { name: "Save fact" }).click();
  await expect(page.getByText("Verified by you")).toBeVisible();
  await page.getByRole("button", { name: "Approve research" }).click();
  await expect(page.getByRole("button", { name: "Reopen research" })).toBeVisible();
});

test("F09-T07: a story can start from its pitch alone, and the creator's notes are a source", async ({
  page,
}) => {
  await stub(page);
  const project = researchProject();
  Object.assign(project.steps[1]!, { state: "ready", current: null });
  Object.assign(project.brief, { genre: "history" });
  const path = "**/api/v1/workspaces/current/projects/" + PROJECT_ID;
  await page.route(path, (r) => {
    if (r.request().method() === "PATCH")
      Object.assign(project.brief, (r.request().postDataJSON() as { direction: object }).direction);
    return r.fulfill({ json: project });
  });
  const calls: unknown[] = [];
  await page.route(path + "/steps/research/run", (r) => {
    calls.push(r.request().postDataJSON());
    return r.fulfill({ json: { jobId: "run", project } });
  });
  await page.goto("/projects/" + PROJECT_ID + "?step=research");
  const draft = page.getByRole("button", { name: "Draft research" });
  await draft.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Add a link, a PDF or your notes"); // prettier-ignore
  await page.getByLabel("Your notes").fill("The keeper wrote a diary.");
  await draft.click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]).toMatchObject({ research: { notes: "The keeper wrote a diary." } });

  await page.getByRole("button", { name: "Genre: History" }).click();
  await page.getByRole("menuitemradio", { name: "Story", exact: true }).click();
  await expect(page.getByRole("button", { name: "Genre: Story" })).toBeEnabled();
  await page.getByLabel("Your notes").clear();
  await draft.click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]).toMatchObject({ research: { search: false, urls: [], pdfs: [] } });
});
