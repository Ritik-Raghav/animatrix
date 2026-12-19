import { expect, test } from "@playwright/test";
import stub, { storageItems } from "./qa-stubs/storage";

test("Storage: see what uses space, clean up leftovers and delete an item", async ({ page }) => {
  await stub(page);
  await page.goto("/storage");
  await expect(page.getByRole("heading", { level: 1, name: "Storage" })).toBeVisible();
  await expect(page.getByText("13.9 GB free on this disk of 116.0 GB")).toBeVisible();
  await expect(page.getByRole("img", { name: /Projects 501 MB, Animations 228 MB/ })).toBeVisible();

  const rows = page.getByRole("table", { name: "What uses space" }).getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("Why Can You See Through Glass?");
  await expect(rows.first()).toContainText("Project. Voice 60 MB, animation 176 MB, sound 39 MB and renders 226 MB"); // prettier-ignore
  await expect(rows.nth(3)).toContainText("Empty");

  const leftovers = page.getByRole("region", { name: "Leftovers" });
  await expect(leftovers).toContainText("312 MB of leftovers");
  await expect(leftovers).toContainText("3 folders from deleted items and 5 files of removed Library sounds"); // prettier-ignore
  await leftovers.getByRole("button", { name: "Clean up" }).click();
  await expect(page.getByRole("dialog")).toContainText("This can’t be undone");
  await page.getByRole("dialog").getByRole("button", { name: "Clean up" }).click();
  await expect(page.getByText("Freed 312 MB on this computer.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Leftovers" })).toHaveCount(0);

  await page.getByRole("button", { name: "More for Light from the Sun is eight minutes old" }).click(); // prettier-ignore
  await page.getByRole("menuitem", { name: "Delete permanently" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Its files (228 MB) are removed from this computer.");
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByText("Freed 228 MB on this computer.")).toBeVisible();
  await expect(rows).toHaveCount(3);
});

test("Storage: a long list pages on the server, kept in the address", async ({ page }) => {
  await stub(page, storageItems(30));
  await page.goto("/storage");
  const rows = page.getByRole("table", { name: "What uses space" }).getByRole("row");
  const pages = page.getByRole("navigation", { name: "Storage pages" });
  await expect(rows).toHaveCount(20);
  await expect(pages).toContainText("1–20 of 34");
  await pages.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/storage\?page=2$/);
  await expect(rows).toHaveCount(14);
});
