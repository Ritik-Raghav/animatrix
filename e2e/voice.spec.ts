import { test, expect } from "@playwright/test";
import { fixture, prepare } from "./qa-stubs/narration";
import { PROJECT_ID } from "./qa-stubs/project";

const path = "/projects/" + PROJECT_ID + "?step=voice";
test("F13-T04: compare recordings, pick another take and explain a failed check", async ({
  page,
}) => {
  const { project, step, content } = fixture();
  await prepare(page, project);
  const track = content.tracks[0]!;
  const b = track.takes[1]!;
  await page.route("**/steps/voice/run", (r) => {
    expect(r.request().postDataJSON().narration).toEqual({ mode: "pick", takeId: b.id });
    track.selected = b.id;
    step.version++;
    return r.fulfill({ json: { jobId: crypto.randomUUID(), project } });
  });
  await page.route("**/steps/voice/approve", (r) => {
    expect(r.request().postDataJSON().reasons[b.id]).toBe("Intentional pause");
    Object.assign(step, { state: "locked", version: 5 });
    return r.fulfill({ json: project });
  });
  await page.goto(path);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("B / Take 2").click();
  await button("Play").click();
  await expect(button("Pause")).toBeVisible();
  await button("Use this take").click();
  await expect(button("Approve and lock")).toBeDisabled();
  await page.getByLabel("Override reason for line 1").fill("Intentional pause");
  await button("Approve and lock").click();
  await expect(button("Remove voice lock")).toBeVisible();
  await expect(button("Regenerate line")).toHaveCount(0);
});
test("F13-T09: generate five takes by default then target one locked line", async ({ page }) => {
  const { project, step, content } = fixture();
  const saved = step.current;
  Object.assign(step, { state: "ready", current: null });
  await prepare(page, project);
  let run = 0;
  await page.route("**/steps/voice/run", (r) => {
    expect(r.request().postDataJSON().narration).toEqual(
      run++ === 0
        ? { mode: "generate", takes: 5 }
        : { mode: "redo", lineId: content.lines[1]!.id, takes: 2 },
    );
    Object.assign(step, { state: "awaiting_review", current: saved, version: step.version + 1 });
    return r.fulfill({ json: { jobId: crypto.randomUUID(), project } });
  });
  await page.goto(path);
  await page.getByRole("button", { name: "Generate narration" }).click();
  await page.getByRole("combobox", { name: "Script line" }).selectOption("1");
  await page.getByRole("combobox", { name: "Takes" }).selectOption("2");
  await page.getByRole("button", { name: "Regenerate line" }).click();
  await expect.poll(() => run).toBe(2);
});

test("F13-T10: seek before playback and scrub a playing narration once per gesture", async ({
  page,
}) => {
  await prepare(page, fixture().project);
  await page.goto(path);
  const slider = page.getByRole("slider", { name: "Seek narration" });
  await expect(slider).toHaveAttribute("max", "30");

  const audio = page.locator("audio");
  const current = () => audio.evaluate((el: HTMLAudioElement) => el.currentTime);
  if (test.info().project.use.hasTouch) await slider.tap();
  else await slider.click();
  await expect(slider.locator("..")).toHaveCSS("outline-style", "none");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(current).toBeGreaterThan(15);
  await expect.poll(current).toBeLessThan(18);
  await audio.evaluate((el) => {
    el.dataset.seeks = "0";
    el.addEventListener("seeking", () => {
      el.dataset.seeks = String(Number(el.dataset.seeks) + 1);
    });
  });
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.7, box.y + 32);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 3, box.y + 32, { steps: 12 });
  await expect(audio).toHaveAttribute("data-seeks", "0");
  await page.mouse.up();
  await expect.poll(current).toBeLessThan(12);
  await expect.poll(current).toBeGreaterThan(10.2);
  await expect(audio).toHaveAttribute("data-seeks", "1");
  await slider.click();
  await expect.poll(current).toBeGreaterThan(15.2);
  await expect(audio).toHaveAttribute("data-seeks", "2");
  await expect(slider.locator("..")).toHaveCSS("outline-style", "none");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.keyboard.press("Tab");
  await expect(slider).toBeFocused();
  await expect(slider.locator("..")).toHaveCSS("outline-style", "solid");
  await slider.press("Home");
  await expect.poll(current).toBe(0);
  await expect(audio).toHaveJSProperty("paused", true);
});

test("F13-T08: record three lines, replace the second and submit only the final takes", async ({
  page,
}) => {
  const { project, step } = fixture();
  const script = project.steps[4]!.current!.content as unknown as { lines: unknown[] };
  script.lines.length = 3;
  Object.assign(step, { state: "ready", current: null });
  await prepare(page, project);
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const context = new AudioContext();
        await context.resume();
        const stream = context.createMediaStreamDestination();
        const oscillator = context.createOscillator();
        oscillator.connect(stream);
        oscillator.start();
        return stream.stream;
      },
    });
  });
  const recordingIds: string[] = [];
  await page.route("**/voice/recordings", (r) => {
    expect(r.request().postDataBuffer()?.subarray(0, 4).toString()).toBe("RIFF");
    const recordingId = crypto.randomUUID();
    recordingIds.push(recordingId);
    return r.fulfill({ json: { recordingId } });
  });
  let submitted = false;
  await page.route("**/steps/voice/run", (r) => {
    expect(r.request().postDataJSON().narration).toEqual({ mode: "recording", recordingIds });
    submitted = true;
    return r.fulfill({ json: { project, jobId: crypto.randomUUID() } });
  });
  await page.goto(path);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Record").click();
  for (const i of [1, 2, 3, 2]) {
    const again = i === 2 && (await button("Record again").isVisible());
    await button(again ? "Record again" : "Record line").click();
    await expect(button("Stop recording")).toBeVisible();
    await page.waitForTimeout(450);
    await button("Stop recording").click();
    await expect(button("Record again")).toBeEnabled();
    await expect(page.getByLabel("Recording preview")).toBeVisible();
    if (i === 3) await button("Previous").click();
    else if (!again) await button("Next line").click();
  }
  await button("Process recording").click();
  await expect.poll(() => submitted).toBe(true);
  expect(recordingIds).toHaveLength(3);
});

test("F13-T06: show a rejected upload and allow choosing another file", async ({ page }) => {
  const { project, step } = fixture();
  Object.assign(step, { state: "ready", current: null });
  await prepare(page, project);
  await page.route("**/voice/recordings", (r) => r.fulfill({ status: 422, json: {} }));
  await page.goto(path);
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await page
    .getByLabel("Narration file")
    .setInputFiles({ name: "invalid.wav", mimeType: "audio/wav", buffer: Buffer.from("invalid") });
  await page.getByRole("button", { name: "Process recording" }).click();
  await expect(page.getByText(/Request failed/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Change file" })).toBeEnabled();
});
