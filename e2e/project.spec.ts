import { expect, test, type Page, type Route } from "@playwright/test";
import { PITCHES, PROJECT, PROJECT_ID } from "./qa-stubs/project";

/*
 * The project screen and starting a video, against a stubbed projects API that keeps state
 * like the real one. The API, worker and state machine are covered by integration tests.
 */

type Project = typeof PROJECT;
type Step = Project["steps"][number];
const NOW = "2026-12-16T10:30:00.000Z";
const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** A project whose Pitches step starts ready, with no draft yet. */
function freshProject(): Project {
  const p = structuredClone(PROJECT);
  const pitches = p.steps[0]!;
  Object.assign(pitches, { state: "ready", version: 0, current: null, versionCount: 0 });
  return p;
}

function draft(step: Step, n: number, note: string | null) {
  Object.assign(step, {
    state: "awaiting_review",
    version: step.version + 1,
    versionCount: n,
    current: {
      id: `0190dddd-0000-7000-8000-00000000030${n}`,
      n,
      content: { pitches: n === 1 ? PITCHES.slice(0, 3) : PITCHES },
      createdBy: "ai",
      modelUsed: "granite4.2:3b",
      promptVersion: "pitches@1",
      note,
      choice: null,
      approvedAt: null,
      createdAt: NOW,
    },
  });
}

async function stubProject(page: Page, project: Project) {
  const calls: { path: string; body: Record<string, unknown>; key: string | null }[] = [];
  const pitches = project.steps[0]!;
  await page.route("**/api/v1/workspaces/current/events", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: "retry: 60000\n\n" }),
  );
  await page.route(`**/api/v1/workspaces/current/projects/${PROJECT_ID}**`, (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(`/api/v1/workspaces/current/projects/${PROJECT_ID}`, "");
    if (route.request().method() === "GET") return json(route, project);
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ path, body, key: route.request().headers()["idempotency-key"] ?? null });
    if (body.version !== pitches.version)
      return json(
        route,
        {
          type: "https://animatrix.dev/errors/conflict",
          title: "Conflict",
          status: 409,
          detail: "This step changed.",
        },
        409,
      );
    if (path === "/steps/pitches/run" || path === "/steps/pitches/request-changes") {
      // The worker answers at once in this stub.
      draft(pitches, pitches.versionCount + 1, (body.note as string | undefined) ?? null);
      return json(route, { jobId: crypto.randomUUID(), project }, 202);
    }
    if (path === "/steps/pitches/approve") {
      const choice = body.choice as number;
      Object.assign(pitches, { state: "approved", version: pitches.version + 1 });
      Object.assign(pitches.current!, { choice, approvedAt: NOW });
      project.title = PITCHES[choice]!.title;
      project.currentStep = "research";
      Object.assign(project.steps[1]!, { state: "ready", version: 1 });
      return json(route, project);
    }
    return json(route, { status: 404, title: "Not found" }, 404);
  });
  return calls;
}

test("F08: write pitches in a project, ask for changes and pick one", async ({ page }) => {
  const project = freshProject();
  const calls = await stubProject(page, project);
  await page.goto(`/projects/${PROJECT_ID}`);
  await expect(page.getByRole("heading", { level: 1, name: PROJECT.title })).toBeVisible();
  const pipeline = page.getByRole("navigation", { name: "Pipeline" });
  if (await pipeline.isVisible())
    await expect(pipeline.getByRole("button", { name: /Pitches.*Ready to start/ })).toHaveAttribute(
      "aria-current",
      "step",
    );

  await page.getByLabel("How many").selectOption("3");
  await page.getByRole("button", { name: "Write pitches" }).click();
  const choices = page.getByRole("group", { name: "Pitches" });
  await expect(choices.getByRole("radio")).toHaveCount(3);
  expect(calls[0]).toMatchObject({ path: "/steps/pitches/run", body: { version: 0, count: 3 } });
  expect(calls[0]!.key).toMatch(/^[0-9a-f-]{36}$/);

  await page.getByRole("button", { name: "Request changes" }).click();
  await page.getByLabel("What should change?").fill("More about how we know");
  await page.getByRole("button", { name: "Send and write again" }).click();
  await expect(choices.getByRole("radio")).toHaveCount(5);
  expect(calls[1]).toMatchObject({
    path: "/steps/pitches/request-changes",
    body: { version: 1, note: "More about how we know", count: 3 },
  });
  await expect(page.getByText(/Version 2 of 2, written by granite4\.2:3b/)).toBeVisible();

  await choices.getByRole("radio", { name: /Why the Sun Hasn't Exploded/ }).check();
  await expect(choices.getByText("Its own weight keeps the fire steady.")).toBeVisible();
  await page.getByRole("button", { name: "Use this pitch" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Why the Sun Hasn't Exploded" }),
  ).toBeVisible();
  expect(calls[2]).toMatchObject({
    path: "/steps/pitches/approve",
    body: { version: 2, choice: 3 },
  });
  await expect(choices.getByText("Chosen")).toBeVisible();

  await page.getByRole("button", { name: "Go to Research" }).click();
  await expect(page).toHaveURL(/step=research/);
  await expect(page.getByRole("button", { name: "Draft research" })).toBeVisible();
});

test("F07-T07: a stale page gets a clear message instead of overwriting", async ({ page }) => {
  const project = structuredClone(PROJECT);
  await stubProject(page, project);
  await page.goto(`/projects/${PROJECT_ID}`);
  await expect(page.getByRole("group", { name: "Pitches" })).toBeVisible();
  // Someone approved in another tab: the server's version moved on.
  project.steps[0]!.version += 1;
  await page.getByRole("button", { name: "Use this pitch" }).click();
  await expect(page.getByRole("alert")).toContainText("This step changed.");
});

test("F06: start a video from a pitch drafted on Home", async ({ page }) => {
  const project = structuredClone(PROJECT);
  let created: Record<string, unknown> | null = null;
  await stubProject(page, project);
  await page.route("**/api/v1/workspaces/current/studio", (route) =>
    json(route, { projects: [], queue: [], activity: [] }),
  );
  await page.route("**/api/v1/workspaces/current/topic-queue", (route) =>
    json(route, { queue: [] }, 201),
  );
  await page.route("**/api/v1/workspaces/current/projects", (route) => {
    created = route.request().postDataJSON() as Record<string, unknown>;
    return json(route, project, 201);
  });
  const jobId = crypto.randomUUID();
  await page.route("**/api/v1/workspaces/current/sample-pitch", (route) =>
    json(route, { jobId }, 202),
  );
  await page.route(`**/api/v1/jobs/${jobId}`, (route) =>
    json(route, {
      id: jobId,
      kind: "sample_pitch",
      state: "succeeded",
      createdAt: NOW,
      startedAt: NOW,
      finishedAt: NOW,
      error: null,
      result: {
        pitches: PITCHES.slice(0, 3),
        provider: "ollama",
        model: "granite4.2:3b",
        requestedModel: "granite4.2:3b",
        usage: { inputTokens: 200, outputTokens: 600 },
        costMicros: 0,
        durationMs: 2300,
        repaired: false,
        promptVersion: "pitches@1",
        warnings: [],
        attempts: [],
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Waiting for you" })).toBeVisible();
  const input = page.getByLabel("Video topic");
  await input.fill("Why is the Sun shining?");
  await input.press("Control+Enter");
  const draft = page.getByRole("region", { name: "Pitch drafts" });
  await draft.getByRole("button", { name: /The Slowest Fire/ }).click();
  await draft.getByRole("button", { name: "Start this video" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${PROJECT_ID}`));
  expect(created).toMatchObject({
    topic: "Why is the Sun shining?",
    format: "explainer",
    pitch: { title: "The Slowest Fire in the Universe" },
  });
});
