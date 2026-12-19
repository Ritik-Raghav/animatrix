import { expect, test } from "@playwright/test";
import stub, { SPEECH_IDS, speeches } from "./qa-stubs/speech";

const W = "/api/v1/workspaces/current/speech";

test("Text to speech: paste text, choose the pace and takes, and generate", async ({ page }) => {
  await stub(page);
  let posted: unknown = null;
  const created = { ...speeches()[0]!, id: "0190dddd-0000-7000-8000-0000000000e9" };
  await page.route(new RegExp(`${W}(\\?.*)?$`), (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ json: { speeches: speeches() } }); // prettier-ignore
    posted = route.request().postDataJSON();
    return route.fulfill({ status: 202, json: created });
  });
  await page.route(`**${W}/${created.id}`, (route) => route.fulfill({ json: created }));
  await page.goto("/speech");

  const list = page.getByRole("list").filter({ hasText: "Your eyes see the past" });
  await expect(list.getByRole("link", { name: /Light from the Sun/ })).toContainText("1 line to check"); // prettier-ignore
  await expect(list.getByRole("link", { name: /Your eyes/ })).toContainText("Voicing, 46%");
  await expect(list.getByRole("link", { name: /sky is dark/ })).toContainText("Failed");

  const form = page.getByRole("form", { name: "New speech" });
  await expect(form.getByRole("link", { name: /Voice: Aiden/ })).toHaveAttribute(
    "href",
    "/providers?tab=voice",
  );
  await form.getByRole("button", { name: "Generate" }).click();
  await expect(form.getByRole("alert")).toHaveText("Write the text first.");
  await form.getByLabel("Text to voice").fill("Light is fast. It still takes time.");
  await expect(form).toContainText("7 words");
  await form.getByRole("button", { name: "Pace: Explainer pace" }).click();
  await page.getByRole("menuitemradio", { name: /Shorts pace/ }).click();
  await form.getByRole("button", { name: "Takes: 3 per paragraph" }).click();
  await page.getByRole("menuitemradio", { name: "5 takes" }).click();
  await form.getByRole("button", { name: "Generate" }).click();
  await expect
    .poll(() => posted)
    .toEqual({
      text: "Light is fast. It still takes time.",
      pace: "short",
      takes: 5,
    });
  await expect(page).toHaveURL(new RegExp(`/speech/${created.id}$`));
  await expect(page.getByRole("progressbar", { name: "Voice progress" })).toHaveAttribute(
    "aria-valuenow",
    "46",
  );
});

test("Text to speech: listen line by line, redo a flagged line and download", async ({ page }) => {
  await stub(page);
  const speech = speeches().find((s) => s.id === SPEECH_IDS.voiced)!;
  let redo: unknown = null;
  await page.route(`**${W}/${speech.id}/redo`, (route) => {
    redo = route.request().postDataJSON();
    return route.fulfill({ status: 202, json: speech });
  });
  await page.goto(`/speech/${speech.id}`);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(speech.title);
  await expect(page.getByText("0:11, read by Aiden.")).toBeVisible();
  await expect(page.locator("audio")).toHaveAttribute("src", speech.audio.mp3);
  await expect(page.getByRole("slider", { name: "Seek narration" })).toBeVisible();
  await expect(page.getByText("Narration", { exact: true })).toBeVisible();
  const lines = page.getByRole("region", { name: "Lines" }).getByRole("listitem");
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(1)).toContainText("drawn out at the end");
  await expect(lines.nth(1).getByRole("button", { name: "Play from 0:04" })).toBeVisible();
  await lines
    .nth(1)
    .getByRole("button", { name: /Redo the line/ })
    .click();
  await expect.poll(() => redo).toEqual({ lineId: speech.lines[1]!.id });

  await page.getByRole("button", { name: "Download" }).click();
  await expect(page.getByRole("menuitem", { name: /MP3/ })).toHaveAttribute(
    "href",
    `${speech.audio.mp3}?download=1`,
  );
  await expect(page.getByRole("menuitem", { name: /WAV/ })).toHaveAttribute(
    "href",
    `${speech.audio.wav}?download=1`,
  );
});
