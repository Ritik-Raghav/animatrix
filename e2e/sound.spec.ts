import { expect, test } from "@playwright/test";
import { sound } from "./qa-stubs/sound";
import { PROJECT_ID } from "./qa-stubs/project";

const path = "/projects/" + PROJECT_ID + "?step=sound";

test("F17-T11: a new sound needs the page check before its file can be added", async ({ page }) => {
  const { project, step, body } = await sound(page);
  let uploaded = "";
  await page.route("**/sound/picks/*/file?checked=1", (route) => {
    uploaded = route.request().url();
    body.picks[0]!.state = "added";
    step.version = 3;
    return route.fulfill({ status: 201, json: project });
  });
  await page.goto(path);
  const row = page.getByRole("listitem").filter({ hasText: "A thin glass ring" });
  await expect(row.getByRole("link", { name: "Crystal Glass Ring" })).toHaveAttribute(
    "href",
    "https://pixabay.com/sound-effects/crystal-glass-ring-0000/",
  );
  const add = row.getByRole("button", { name: "Add the downloaded file" });
  await expect(add).toBeDisabled();
  await row.getByLabel("The page isn’t Content ID registered or AI-generated").check();
  await expect(add).toBeEnabled();
  await row.locator("input[type=file]").setInputFiles({
    name: "glass-ring.mp3",
    mimeType: "audio/mpeg",
    buffer: Buffer.from("ID3"),
  });
  await expect.poll(() => uploaded).toContain("0190dddd-0000-7000-8000-0000000000a1");
  await expect(page.getByRole("button", { name: "Mix with the 2 new sounds" })).toBeVisible();
});

test("F17-T12: review the mix, read its numbers and credits, then ask for changes", async ({
  page,
}) => {
  process.env.QA_SOUND = "mix";
  let project, step;
  try {
    ({ project, step } = await sound(page));
  } finally {
    delete process.env.QA_SOUND;
  }
  const calls: string[] = [];
  await page.route("**/steps/sound/versions", (route) => {
    calls.push("versions");
    const posted = route.request().postDataJSON() as { content: { comments: { text: string }[] } };
    expect(posted.content.comments.map((c) => c.text)).toContain("Bring the piano in earlier.");
    step.version = 3;
    return route.fulfill({ json: project });
  });
  await page.route("**/steps/sound/request-changes", (route) => {
    calls.push("request-changes");
    expect((route.request().postDataJSON() as { version: number }).version).toBe(3);
    return route.fulfill({ status: 202, json: { jobId: crypto.randomUUID(), project } });
  });
  await page.goto(path);
  await expect(
    page.getByText(/Mastered to −14\.0 LUFS with true peaks at −1\.4 dBTP/),
  ).toBeVisible();
  await expect(page.getByText(/Every target is met\./)).toBeVisible();
  await page.getByText("Credits for the description").click();
  await expect(
    page.getByText(/Emotional Piano by AtlasAudio \(Pixabay Content License\)/),
  ).toBeVisible();
  await expect(page.getByText(/glass-ping/)).toHaveCount(0);
  await page.getByLabel("Comment at the current moment").fill("Bring the piano in earlier.");
  await page.getByRole("button", { name: "Add at this moment" }).click();
  await page.getByRole("button", { name: "Request changes" }).click();
  await expect.poll(() => calls).toEqual(["versions", "request-changes"]);
});

test("F17-T13: the first run explains where the sounds come from", async ({ page }) => {
  process.env.QA_SOUND = "new";
  try {
    await sound(page);
  } finally {
    delete process.env.QA_SOUND;
  }
  await page.goto(path);
  await expect(page.getByText("Design the sound", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Design the sound" })).toBeEnabled();
});
