import { expect, test } from "@playwright/test";
import stub, { CLIP_IDS, clips } from "./qa-stubs/clips";

const W = "/api/v1/workspaces/current/clips";

test("Animation: write a script, pick a length and a shape, and generate", async ({ page }) => {
  await stub(page);
  let posted: unknown = null;
  const created = { ...clips()[0]!, id: "0190dddd-0000-7000-8000-0000000000c9" };
  await page.route(new RegExp(`${W}(\\?.*)?$`), (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ json: { clips: clips() } });
    posted = route.request().postDataJSON();
    return route.fulfill({ status: 202, json: created });
  });
  await page.route(`**${W}/${created.id}`, (route) => route.fulfill({ json: created }));
  await page.goto("/animation");

  const rows = page.getByRole("list").filter({ hasText: "Your eyes see the past" });
  await expect(rows.getByRole("link", { name: /Light from the Sun/ })).toContainText("Rendered");
  await expect(rows.getByRole("link", { name: /Your eyes see/ })).toContainText("Generating, 37%");
  await expect(rows.getByRole("link", { name: /sky is dark/ })).toContainText("Failed");

  const form = page.getByRole("form", { name: "New animation" });
  await form.getByRole("button", { name: "Generate" }).click();
  await expect(form.getByRole("alert")).toHaveText("Write the script first.");
  await form.getByLabel("Script").fill("Stars shine because they are hot. Their light is old.");
  await form.getByRole("button", { name: "Length: 30 s" }).click();
  await page.getByRole("menuitemradio", { name: "1 min", exact: true }).click();
  await form.getByRole("button", { name: "Length: 1 min" }).click();
  await page.getByLabel("Exactly").fill("45");
  await page.getByLabel("Exactly").press("Enter");
  await page.keyboard.press("Escape");
  await expect(form.getByRole("button", { name: "Length: 45 s" })).toBeVisible();
  await form.getByRole("button", { name: /Shape: Landscape/ }).click();
  await page.getByRole("menuitemradio", { name: /Portrait/ }).click();
  await form.getByRole("button", { name: "Tone: Curious" }).click();
  await page.getByRole("menuitemradio", { name: "Horror" }).click();
  await expect(form).toContainText("10 words");
  await form.getByRole("button", { name: "Generate" }).click();
  await expect
    .poll(() => posted)
    .toEqual({
      script: "Stars shine because they are hot. Their light is old.",
      seconds: 45,
      format: "short",
      tone: "horror",
    });
  await expect(page).toHaveURL(new RegExp(`/animation/${created.id}$`));
  await expect(page.getByRole("progressbar", { name: "Animation progress" })).toHaveAttribute(
    "aria-valuenow",
    "37",
  );
});

test("Animation: preview, render in 4K, download, and generate again with a note", async ({
  page,
}) => {
  await stub(page);
  const calls: { path: string; body: unknown }[] = [];
  const clip = clips().find((c) => c.id === CLIP_IDS.rendered)!;
  for (const action of ["render", "generate"])
    await page.route(`**${W}/${clip.id}/${action}`, (route) => {
      calls.push({ path: action, body: route.request().postDataJSON() });
      return route.fulfill({ status: 202, json: clip });
    });
  await page.goto(`/animation/${clip.id}`);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(clip.title);
  await expect(page.getByLabel("Animation preview")).toHaveAttribute("src", clip.preview);
  const renders = page.getByRole("region", { name: "Renders" });
  await expect(renders.getByRole("listitem")).toHaveCount(2);
  await expect(renders.getByRole("listitem").first()).toContainText("186 MB");
  await expect(renders.getByRole("listitem").nth(1)).toContainText("before the latest generation");
  await expect(renders.getByRole("link", { name: "Download" }).first()).toHaveAttribute(
    "href",
    `${clip.renders[0]!.url}?download=1`,
  );

  await page.getByRole("button", { name: "Render" }).click();
  await page.getByRole("menuitem", { name: /4K/ }).click();
  await expect.poll(() => calls).toEqual([{ path: "render", body: { quality: "4k" } }]);

  const form = page.getByRole("form", { name: "Generate again" });
  await form.getByLabel("What should change?").fill("Slower pull back to the stars");
  await form.getByRole("button", { name: "Generate again" }).click();
  await expect
    .poll(() => calls.at(-1))
    .toEqual({
      path: "generate",
      body: {
        script: clip.script,
        seconds: 20,
        format: "short",
        tone: "curious",
        note: "Slower pull back to the stars",
      },
    });
});
