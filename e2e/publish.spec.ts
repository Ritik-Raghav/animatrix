import { test, expect } from "@playwright/test";
import { publishing } from "./qa-stubs/publish";
import { PROJECT_ID } from "./qa-stubs/project";
const path = "/projects/" + PROJECT_ID + "?step=publish";
test("F20-T04: preview three covers, choose a title and review captions", async ({ page }) => {
  await publishing(page);
  await page.goto(path);
  await expect(page.getByRole("img", { name: "Deep inside" })).toHaveJSProperty(
    "naturalWidth",
    1280,
  );
  await expect(page.getByRole("img", { name: "Deep inside" }).locator("..")).toHaveCSS(
    "width",
    "168px",
  );
  await page.getByRole("radio", { name: "Cover 2" }).check();
  await page.getByText("The longest part of sunlight’s journey", { exact: true }).first().click();
  await expect(page.getByLabel("Selected title")).toHaveValue(
    "The longest part of sunlight’s journey",
  );
  await page.getByRole("button", { name: "Captions", exact: true }).click();
  await page.getByRole("button", { name: "Add number" }).click();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await page.getByLabel("Spoken phrase").fill("eight");
  await page.getByLabel("Display as").fill("8");
  await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled();
  await page.getByRole("button", { name: "Description", exact: true }).click();
  await page.getByLabel("Opening and journey").fill("AI-generated");
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
});
test("F20-T05: ZIP download appears after the creator approves", async ({ page }) => {
  const { project, step } = await publishing(page);
  await page.route("**/steps/publish/approve", (r) => {
    step.state = "approved";
    step.version++;
    return r.fulfill({ json: project });
  });
  await page.goto(path);
  await expect(page.getByText("Download ZIP")).toHaveCount(0);
  await page.getByRole("button", { name: "Approve kit" }).click();
  await expect(page.getByText("Download ZIP")).toHaveAttribute("href", /kit.zip\?v=/);
});
