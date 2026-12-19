import { expect, test } from "@playwright/test";
import stub, { largeLibrary, libraryItems } from "./qa-stubs/library";

const W = "/api/v1/workspaces/current/library";

test("Library: browse, search and filter sounds by type and licence", async ({ page }) => {
  await stub(page);
  await page.goto("/assets");

  const table = page.getByRole("table", { name: "Library" });
  await expect(table.getByRole("row")).toHaveCount(10);
  await expect(page.getByText("4 music tracks, 4 sound effects, 1 narration and 1 video.")).toBeVisible(); // prettier-ignore

  await page.getByRole("radio", { name: "Music" }).click();
  await expect(table.getByRole("row")).toHaveCount(4);
  await expect(table).toContainText("Has vocals, so the sound designer skips it");

  await page.getByRole("radio", { name: "All" }).click();
  await page.getByLabel("Licence").selectOption("attention");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("Night Drive");
  await expect(table).toContainText("Summer Pop Vocal");

  await page.getByLabel("Licence").selectOption("");
  await page.getByLabel("Search the library").fill("lordsonny");
  await expect(table.getByRole("row")).toHaveCount(1);
  await expect(page.getByText("1 of 10 match.")).toBeVisible();
  const row = table.getByRole("row").first();
  await expect(row).toContainText("Effect by LordSonny");
  await expect(row).toContainText("3.0 s");
  await row.getByRole("button", { name: "More for Whoosh Cinematic" }).click();
  await expect(page.getByRole("menuitem", { name: "Download" })).toHaveAttribute(
    "href",
    `${W}/sounds/0190dddd-0000-7000-8000-000000000305/file?download=1`,
  );
  // Used in a mix: it can't be removed from here.
  await expect(page.getByRole("menuitem", { name: "Remove from the library" })).toHaveCount(0);
});

test("Library: add a sound with its licence, and remove one nothing uses", async ({ page }) => {
  await stub(page);
  let added = "";
  let removed = "";
  await page.route(`**${W}/sounds?*`, (route) => {
    added = route.request().url();
    return route.fulfill({ status: 201, json: { items: libraryItems() } });
  });
  await page.route(`**${W}/sounds/*`, (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    removed = route.request().url();
    return route.fulfill({ json: { items: libraryItems().slice(1) } });
  });
  await page.goto("/assets");

  await page.getByRole("button", { name: "Add a sound" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add to the library" }).click();
  await expect(dialog).toContainText("Choose the sound file.");
  await dialog.getByLabel("File").setInputFiles({ name: "calm-pad.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("ID3") }); // prettier-ignore
  await expect(dialog.getByLabel("Title")).toHaveValue("calm pad");
  await dialog.getByRole("button", { name: "Add to the library" }).click();
  await expect(dialog).toContainText("Add the page the sound came from");
  await expect(dialog).toContainText("Confirm the page isn’t Content ID registered");
  await dialog.getByLabel("Creator").fill("Me");
  await dialog.getByLabel("Page it came from").fill("https://pixabay.com/music/calm-pad/");
  await dialog.getByLabel("The page isn’t Content ID registered or AI-generated").check();
  await dialog.getByRole("button", { name: "Add to the library" }).click();
  await expect.poll(() => added).toContain("licence=pixabay");
  expect(added).toContain("checked=1");
  expect(added).toContain("role=music");
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "More for Emotional Piano" }).click();
  await page.getByRole("menuitem", { name: "Remove from the library" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect.poll(() => removed).toContain("/sounds/0190dddd-0000-7000-8000-000000000302");
});

test("Library: a long library pages through 50 at a time, kept in the address", async ({
  page,
}) => {
  await stub(page, largeLibrary());
  await page.goto("/assets");
  const rows = page.getByRole("table", { name: "Library" }).getByRole("row");
  const pages = page.getByRole("navigation", { name: "Library pages" });
  await expect(rows).toHaveCount(50);
  await expect(pages).toContainText("1–50 of 130");
  await pages.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/assets\?page=2$/);
  await expect(pages).toContainText("51–100 of 130");
  await expect(rows.first()).toContainText("Foley 041");

  await page.goBack();
  await expect(pages).toContainText("1–50 of 130");
  await page.goto("/assets?page=3");
  await expect(rows).toHaveCount(30);
  // A new filter starts again from page 1.
  await page.getByRole("radio", { name: "Music" }).click();
  await expect(page).toHaveURL(/\/assets$/);
  await expect(rows).toHaveCount(4);
  await expect(pages).toHaveCount(0);
});
