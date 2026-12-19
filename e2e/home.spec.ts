import { expect, test } from "@playwright/test";
import { useSampleStudio } from "./sample-studio";

test.beforeEach(({ page }) => useSampleStudio(page));

test("F06-T06: the topic queue reorders by keyboard and drag, survives refresh and feeds Home", async ({
  page,
  isMobile,
}) => {
  await page.goto("/queue");
  const rows = page.getByRole("region", { name: "Queue" }).getByRole("listitem");
  await rows.nth(1).getByRole("button", { name: / up$/ }).press("Enter");
  await expect(rows.first()).toContainText("Moon");
  await page.reload();
  await expect(rows.first()).toContainText("Moon");
  if (!isMobile) {
    const frames = rows.locator("[data-drag-handle]");
    // The list can still shift while the font and page entrance settle after reload.
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      );
    });
    await frames.first().hover();
    await page.mouse.down();
    // The lifted row follows the pointer and the row it passes slides up out of its way.
    const below = async () => (await frames.nth(1).boundingBox())!;
    const box = await below();
    await page.mouse.move(box.x + 20, box.y + box.height - 4, { steps: 8 });
    await expect(rows.first()).toHaveAttribute("data-dragging", "true");
    const offset = (el: Element) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
    await expect.poll(() => rows.first().evaluate(offset)).toBeGreaterThan(40);
    await expect.poll(() => rows.nth(1).evaluate(offset)).toBeLessThan(-40);
    // Escape puts everything back.
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect.poll(() => rows.nth(1).evaluate(offset)).toBe(0);
    await expect(rows.first()).toContainText("Moon");
    await frames.first().hover();
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + box.height - 4, { steps: 8 });
    await page.mouse.up();
    await expect(rows.first()).toContainText("Sun");
    // It glides into its new place and comes to rest there.
    await expect.poll(() => rows.nth(1).evaluate(offset)).toBe(0);
    await expect(rows.nth(1)).not.toHaveAttribute("data-dragging");
  }
  // Home shows the same order; using a topic from the queue keeps the other draft.
  await page.goto("/");
  const upNext = page.getByRole("region", { name: "Up next" }).getByRole("listitem");
  await expect(upNext).toHaveCount(3);
  await expect(upNext.first()).toContainText(isMobile ? "Moon" : "Sun");
  await page.getByRole("radio", { name: "Script" }).click();
  await page.getByLabel("Video script").fill("Keep this line");
  await page.getByRole("link", { name: "Edit queue" }).click();
  await rows.first().getByRole("button", { name: "Use topic" }).click();
  await expect(page).toHaveURL(/\/$/);
  const topic = page.getByLabel("Video topic");
  await expect(topic).toBeFocused();
  await expect(topic).toHaveValue(isMobile ? /^The Moon/ : /^The Sun/);
  await page.getByRole("radio", { name: "Script" }).click();
  await expect(page.getByLabel("Video script")).toHaveValue("Keep this line");
});

test("F28-T02: open a frame, review a sample decision and undo it from the preview", async ({
  page,
}) => {
  await page.goto("/");
  const reel = page.getByRole("region", { name: "In production" });
  await reel.getByRole("button", { name: "Light Never Ages" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Pick a title and a thumbnail" }).click();
  await dialog.getByRole("radio").last().check();
  await dialog.getByRole("button", { name: "Use selection" }).click();
  await expect(reel).toContainText("How Far Can Light");
  await page.reload();
  await expect(reel).toContainText("How Far Can Light");
  await reel.getByRole("button", { name: /How Far Can Light/ }).click();
  await dialog.getByRole("button", { name: "Undo: Title and thumbnail selected" }).click();
  await expect(dialog).toHaveAccessibleName("Light Never Ages");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(reel).toContainText("Light Never Ages");
  await expect(page.getByRole("region", { name: "Waiting for you" })).toContainText("3 pending");
});

test("F28-T02: attach a scene template to the draft from the composer and remove it", async ({
  page,
}) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: /^Scene template/ });
  await expect(trigger).toHaveAccessibleName("Scene template: none");
  await trigger.click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitemradio")).toHaveCount(7);
  await menu.getByRole("menuitemradio", { name: /Globe dive/ }).click();
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveAccessibleName("Scene template: Globe dive");
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect(menu.getByRole("menuitemradio", { name: /Globe dive/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await menu.getByRole("menuitemradio", { name: "No template" }).click();
  await expect(trigger).toHaveAccessibleName("Scene template: none");
});

test("F28-T02: Home dialogs stay centred through opening and closing and return focus", async ({
  page,
}) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: /Pick a title and a thumbnail/ });
  await page.evaluate(() => {
    document.addEventListener("animationstart", (event) => {
      const element = event.target;
      if (!(element instanceof HTMLElement) || element.role !== "dialog") return;
      const rect = element.getBoundingClientRect();
      document.body.dataset[
        event.animationName === "dialog-in" ? "openingOffset" : "closingOffset"
      ] = String(Math.abs(rect.left + rect.width / 2 - window.innerWidth / 2));
    });
  });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => Number(document.body.dataset.openingOffset)))
    .toBeLessThan(1);
  await dialog.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished));
  });
  const offset = await dialog.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return Math.abs(r.top + r.height / 2 - window.innerHeight / 2);
  });
  expect(offset).toBeLessThan(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => Number(document.body.dataset.closingOffset))).toBeLessThan(1);
  await expect(trigger).toBeFocused();
});

test("F28-T03: reduced motion keeps a tall preview usable in a short viewport", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto("/");
  await page.getByRole("button", { name: "Light Never Ages", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const bounds = await dialog.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      top: r.top,
      bottom: r.bottom,
      duration: parseFloat(getComputedStyle(el).animationDuration),
    };
  });
  expect(bounds.top).toBeGreaterThanOrEqual(0);
  expect(bounds.bottom).toBeLessThanOrEqual(360);
  expect(bounds.duration).toBeLessThan(0.001);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("F28-T02: a long script grows, scrolls and retains the selection across modes", async ({
  page,
}) => {
  await page.goto("/");
  const topic = page.getByLabel("Video topic");
  await topic.fill("Why are stars bright?");
  await page.getByRole("radio", { name: "Script", exact: true }).click();
  const script = page.getByLabel("Video script");
  const shortHeight = await script.evaluate((el) => el.clientHeight);
  await script.fill("One two three four five.\n".repeat(300));
  await expect(page.getByText("1,500 words")).toBeVisible();
  await expect(page.getByText("≈ 10:00 at 150 wpm")).toBeVisible();
  const height = await script.evaluate((el) => el.clientHeight);
  expect(height).toBeGreaterThan(shortHeight);
  expect(await script.evaluate((el) => el.scrollHeight)).toBeGreaterThan(height);
  await script.evaluate((field: HTMLTextAreaElement) => {
    field.setSelectionRange(300, 312);
    field.scrollTop = 240;
  });
  await page.getByRole("radio", { name: "Topic", exact: true }).click();
  await expect(topic).toHaveValue("Why are stars bright?");
  await page.getByRole("radio", { name: "Script", exact: true }).click();
  await expect
    .poll(() =>
      script.evaluate((el: HTMLTextAreaElement) => [
        el.selectionStart,
        el.selectionEnd,
        el.scrollTop,
      ]),
    )
    .toEqual([300, 312, 240]);
  await script.clear();
  await expect.poll(() => script.evaluate((el) => el.clientHeight)).toBe(shortHeight);
  await page.getByRole("button", { name: /^Format:/ }).click();
  await page.getByRole("menuitemradio", { name: /Short, under/ }).click();
  await expect(page.getByRole("button", { name: /^Format:/ })).toHaveAccessibleName(
    "Format: Short, under 60 s",
  );
  await page.getByRole("button", { name: "Break into lines" }).click();
  await expect(script).toBeFocused();
  await expect(script).toHaveAccessibleDescription("Paste the script first.");
  await script.fill("A fresh script.");
  await expect(script).not.toHaveAttribute("aria-invalid", "true");
});

test("F28-T02: review pending decisions, clear the list and undo by keyboard", async ({ page }) => {
  await page.goto("/");
  const waiting = page.getByRole("region", { name: "Waiting for you" });
  const dialog = page.getByRole("dialog");
  const title = waiting.getByRole("button", { name: /Pick a title/ });
  const scripts = waiting.getByRole("button", { name: /Approve the three/ });
  const sound = waiting.getByRole("button", { name: /Review the sound cues/ });
  await title.press("Enter");
  await expect(dialog.getByRole("button", { name: "Use selection" })).toBeDisabled();
  await dialog.getByRole("radio").first().check();
  await dialog.getByRole("button", { name: "Use selection" }).click();
  await expect(scripts).toBeFocused();
  await scripts.press("Enter");
  await expect(dialog.getByRole("heading", { name: /Short [123]/ })).toHaveCount(3);
  await expect(dialog.getByText(/≈ 0:/)).toHaveCount(3);
  await dialog.getByRole("button", { name: "Approve all three" }).click();
  await expect(sound).toBeFocused();
  await sound.press("Enter");
  await expect(dialog.getByText("04:12")).toBeVisible();
  await expect(dialog.getByText(/no audio attached/)).toBeVisible();
  await dialog.getByRole("button", { name: "Approve cues" }).click();
  const undo = waiting.getByRole("button", { name: "Undo" });
  await expect(undo).toBeFocused();
  await expect(waiting).toContainText("All caught up");
  await undo.press("Enter");
  await expect(sound).toBeFocused();
  await expect(waiting).toContainText("1 pending");
  await page.reload();
  await expect(sound).toBeVisible();
  await expect(waiting).toContainText("Shorts scripts approved");
});

test("F28-T02: browse the reel, compare previews and return from a review", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  const reel = page.getByRole("region", { name: "In production" });
  const frames = reel.getByRole("article");
  await expect(frames.first()).toContainText("Step 10 of 12");
  if (isMobile) {
    // Wait for initial route scroll restoration before testing horizontal reel navigation.
    await page.waitForLoadState("networkidle");
    await reel.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect(frames.first()).toBeInViewport({ ratio: 0.95 });
    const previous = reel.getByRole("button", { name: "Previous project" });
    await expect(previous).toHaveAttribute("aria-disabled", "true");
    await reel.getByRole("button", { name: "Next project" }).click();
    await expect(frames.nth(1)).toBeInViewport({ ratio: 0.95 });
    await previous.click();
    await expect(frames.first()).toBeInViewport({ ratio: 0.95 });
  }
  const first = frames.first().getByRole("button");
  await first.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Previous project" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.keyboard.press("ArrowRight");
  await expect(dialog).toHaveAccessibleName("Light Never Ages");
  await expect(dialog).toContainText("Step 12 of 12");
  await dialog.getByRole("button", { name: "Pick a title and a thumbnail" }).click();
  await dialog.getByRole("button", { name: "Back to preview" }).click();
  await expect(dialog).toBeFocused();
  await dialog.getByRole("button", { name: "Next project" }).click();
  await expect(dialog).toHaveAccessibleName("The Middle of Everything");
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("button", { name: "Next project" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(dialog).toContainText("Step 12 of 12");
  await page.keyboard.press("ArrowLeft");
  await expect(dialog).toHaveAccessibleName("The Middle of Everything");
  await page.keyboard.press("Escape");
  await expect(first).toBeFocused();
});

test("F28-T06: create a topic, edit its hook, remove and restore it", async ({ page }) => {
  await page.goto("/queue");
  const section = page.getByRole("region", { name: "Queue" });
  const dialog = page.getByRole("dialog");
  await section.getByRole("button", { name: "Add topic" }).click();
  await dialog.getByRole("button", { name: "Add to queue" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Enter a topic title.");
  await dialog.getByLabel("Topic title").fill("  Why does ice float?  ");
  await dialog.getByRole("button", { name: "Add to queue" }).click();
  const row = section.getByRole("listitem").filter({ hasText: "Why does ice float?" });
  await expect(row).toContainText("no hook yet");
  await row.getByRole("button", { name: /Edit Why/ }).click();
  await dialog.getByLabel(/Opening hook/).fill("Look at this glass.");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(row).toContainText("Look at this glass.");
  await row.getByRole("button", { name: / up$/ }).click();
  await expect(row).toContainText("Video 8");
  await row.getByRole("button", { name: /Edit Why/ }).click();
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(row).toContainText("Video 8");
  await page.reload();
  await expect(row).toContainText("Look at this glass.");
  await row.getByRole("button", { name: "Use topic" }).click();
  await expect(page.getByLabel("Video topic")).toHaveValue(
    "Why does ice float? Look at this glass.",
  );
  await expect(page.getByLabel("Video topic")).toBeFocused();
});

test("F08-T04: draft from a topic, compare the returned pitches and save a hook", async ({
  page,
}) => {
  const topic = "Why do oceans glow at night?";
  const jobId = crypto.randomUUID();
  let submissions = 0;
  let ready = false;
  const pitches = ["A sea of stars", "Light as a warning", "The glow beneath a wave"].map(
    (title) => ({
      title,
      hook: `What makes this possible? ${title}.`,
      journey: ["A breaking wave", "A single cell", "A chemical reaction"],
      surprises: ["Motion can trigger light"],
      reveal: "The light comes from living cells.",
    }),
  );
  await page.route("**/api/v1/workspaces/current/sample-pitch", (route) => {
    submissions++;
    expect(route.request().postDataJSON()).toEqual({
      topic,
      format: "short",
      count: 3,
      template: "diagram",
    });
    return route.fulfill({ status: 202, json: { jobId } });
  });
  await page.route("**/api/v1/jobs/" + jobId, (route) =>
    route.fulfill({
      json: {
        id: jobId,
        kind: "sample_pitch",
        state: ready ? "succeeded" : "running",
        createdAt: new Date().toISOString(),
        startedAt: null,
        finishedAt: null,
        error: null,
        result: ready
          ? {
              pitches,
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
            }
          : null,
      },
    }),
  );
  await page.goto("/");
  const input = page.getByLabel("Video topic");
  await input.fill(topic);
  await page.getByRole("button", { name: /^Format:/ }).click();
  await page.getByRole("menuitemradio", { name: /Short, under/ }).click();
  await page.getByRole("button", { name: /^Scene template/ }).click();
  await page.getByRole("menuitemradio", { name: /Diagram build/ }).click();
  await input.press("Control+Enter");
  const draft = page.getByRole("region", { name: "Pitch drafts" });
  await expect(draft.getByText(/Drafting/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Draft pitches" })).toBeDisabled();
  await input.press("Control+Enter");
  ready = true;
  await draft.getByRole("button", { name: /Light as a warning/ }).click();
  await expect(draft.getByText(pitches[1]!.hook)).toBeVisible();
  await draft.getByRole("button", { name: "Add to Topic queue" }).click();
  await draft.getByRole("link", { name: "View in Topic queue" }).click();
  await expect(page.getByText(pitches[1]!.title, { exact: true })).toBeVisible();
  await page.goBack();
  await expect(input).toHaveValue(topic);
  await expect(draft.getByRole("group", { name: "Choose a pitch" })).toBeVisible();
  expect(submissions).toBe(1);
});

test("F08-T01: a failed job keeps the topic available for a retry", async ({ page }) => {
  const jobId = crypto.randomUUID();
  await page.route("**/api/v1/workspaces/current/sample-pitch", (route) =>
    route.fulfill({ status: 202, json: { jobId } }),
  );
  await page.route("**/api/v1/jobs/" + jobId, (route) =>
    route.fulfill({
      json: {
        id: jobId,
        kind: "sample_pitch",
        state: "failed",
        createdAt: new Date().toISOString(),
        startedAt: null,
        finishedAt: null,
        result: null,
        error: { code: "auth", message: "The provider rejected the API key." },
      },
    }),
  );
  await page.goto("/");
  await page.getByLabel("Video topic").fill("Why do tides change?");
  const submit = page.getByRole("button", { name: "Draft pitches" });
  await submit.click();
  await expect(page.getByText("The provider rejected the API key.")).toBeVisible();
  await expect(page.getByLabel("Video topic")).toHaveValue("Why do tides change?");
  await expect(submit).toBeEnabled();
});

test("F28-T02: break a pasted script into lines locally", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "Script" }).click();
  await page.getByLabel("Video script").fill("One wave breaks. Another follows.\nA third arrives.");
  await page.getByRole("button", { name: "Break into lines" }).click();
  await expect(page.getByRole("region", { name: "Script lines" }).getByRole("listitem")).toHaveText(
    ["One wave breaks.", "Another follows.", "A third arrives."],
  );
});
