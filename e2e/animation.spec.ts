import { expect, test } from "@playwright/test";
import { animation } from "./qa-stubs/animation";
import { PROJECT_ID } from "./qa-stubs/project";

const path = "/projects/" + PROJECT_ID + "?step=scenes";
type Content = Awaited<ReturnType<typeof animation>>["content"];

test("F16-T12: comment at a moment of the batch preview, then ask for changes", async ({
  page,
}) => {
  const { project, step, content } = await animation(page);
  const calls: string[] = [];
  await page.route("**/steps/scenes/versions", (route) => {
    const body = route.request().postDataJSON() as { content: Content; version: number };
    calls.push("versions");
    expect(body.version).toBe(3);
    const b = body.content.batches[1]!;
    expect(b.review).toBe("changes");
    expect(b.comments.map((c) => c.text)).toEqual([
      "Hold the cutaway a beat longer before the rays move.",
      "Make the core glow warmer.",
    ]);
    // The comment is pinned to the batch's own clock: frame 690 plus the playhead.
    expect(b.comments[1]!.frame).toBeGreaterThanOrEqual(690);
    expect(body.content.batches[0]).toEqual(content.batches[0]);
    Object.assign(step.current!, { content: body.content });
    step.version = 4;
    return route.fulfill({ json: project });
  });
  await page.route("**/steps/scenes/request-changes", (route) => {
    const body = route.request().postDataJSON() as { version: number; note: string };
    calls.push("request-changes");
    expect(body.version).toBe(4);
    Object.assign(step, { state: "queued" });
    return route.fulfill({ status: 202, json: { jobId: crypto.randomUUID(), project } });
  });
  await page.goto(path);
  await expect(page.getByRole("button", { name: /Batch 2.*Ready to review/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const video = page.getByLabel("Batch 2 preview");
  await expect(video).toHaveJSProperty("readyState", 4, { timeout: 10_000 });
  await page.getByText("The layout audit found 1 problem").click();
  await page.getByRole("button", { name: "0:14.0" }).click();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(2);
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  await page.getByLabel("Comment at the current moment").fill("Make the core glow warmer.");
  await page.getByRole("button", { name: "Add at this moment" }).click();
  await expect(page.getByText("Make the core glow warmer.")).toBeVisible();
  await page.getByRole("button", { name: "Request changes" }).click();
  await expect.poll(() => calls).toEqual(["versions", "request-changes"]);
});

test("F16-T13: approve a batch, then animate the next; the step waits for every batch", async ({
  page,
}) => {
  const { project, step } = await animation(page);
  await page.route("**/steps/scenes/versions", (route) => {
    const body = route.request().postDataJSON() as { content: Content };
    expect(body.content.batches.map((b) => b.review)).toEqual(["approved", "approved", "pending"]);
    Object.assign(step.current!, { content: body.content });
    step.version = 4;
    return route.fulfill({ json: project });
  });
  let ran = false;
  await page.route("**/steps/scenes/run", (route) => {
    ran = true;
    Object.assign(step, { state: "queued" });
    return route.fulfill({ status: 202, json: { jobId: crypto.randomUUID(), project } });
  });
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Approve animation" })).toHaveCount(0);
  await page.getByRole("button", { name: "Approve batch 2" }).click();
  await page.getByRole("button", { name: "Animate batch 3" }).click();
  await expect.poll(() => ran).toBe(true);
  await expect(page.getByText("Waiting for a worker")).toBeVisible();
});

test("F16-T14: the first run explains the batches before animating", async ({ page }) => {
  process.env.QA_ANIMATION = "new";
  try {
    await animation(page);
  } finally {
    delete process.env.QA_ANIMATION;
  }
  await page.goto(path);
  await expect(page.getByText("Animate your video")).toBeVisible();
  await expect(page.getByRole("list", { name: "Batches" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Animate batch 1" })).toBeEnabled();
});

test("F23-T07: a running batch shows what it's doing, the bar and the time left", async ({
  page,
}) => {
  const { step } = await animation(page);
  Object.assign(step, {
    state: "running",
    job: {
      id: crypto.randomUUID(),
      state: "running",
      progress: 40,
      phase: "Checking the layout every sixth frame",
      error: null,
      createdAt: new Date(Date.now() - 10 * 60_000).toISOString(),
    },
  });
  await page.goto(path);
  await expect(page.getByText("Checking the layout every sixth frame")).toBeVisible();
  const bar = page.getByRole("progressbar", { name: "Animation progress" });
  await expect(bar).toHaveAttribute("aria-valuenow", "40");
  await expect(page.getByText(/40% done\. About 15 min left\./)).toBeVisible();
  await expect(page.getByText("You can leave this page; it keeps going.")).toBeVisible();
});
