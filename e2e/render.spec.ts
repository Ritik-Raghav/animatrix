import { expect, test } from "@playwright/test";
import { renderFixture } from "./qa-stubs/render";
import { PROJECT_ID } from "./qa-stubs/project";
const path = "/projects/" + PROJECT_ID + "?step=render";
test("F18-T02: start with the studio master or choose a smaller output", async ({ page }) => {
  const { project } = await renderFixture(page, true);
  let preset = "";
  await page.route("**/steps/render/run", (route) => {
    preset = route.request().postDataJSON().preset;
    return route.fulfill({ status: 202, json: { jobId: crypto.randomUUID(), project } });
  });
  await page.goto(path);
  const choice = page.getByRole("combobox", { name: "Output" });
  await expect(choice).toHaveValue("4k60");
  await choice.selectOption("1080p30");
  await expect(page.getByText("1920 × 1080", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Render and check" }).click();
  await expect.poll(() => preset).toBe("1080p30");
});
test("F19-T02: jump to a finding and record the reason to approve a failed check", async ({
  page,
}) => {
  const { project, step } = await renderFixture(page);
  let reason = "";
  await page.route("**/steps/render/approve", (route) => {
    reason = route.request().postDataJSON().reasons.override;
    step.state = "approved";
    return route.fulfill({ json: project });
  });
  await page.goto(path);
  await expect(page.getByRole("link", { name: "Download master" })).toHaveAttribute(
    "href",
    /master.mp4/,
  );
  const approve = page.getByRole("button", { name: "Approve master" });
  await expect(approve).toBeDisabled();
  await page.getByRole("button", { name: /Go to .*frame 30/ }).click();
  await expect(page.locator("video")).toHaveJSProperty("currentTime", 0.5);
  await page.getByLabel("Reason for approving with failed checks").fill("Intentional cut");
  await approve.click();
  await expect.poll(() => reason).toBe("Intentional cut");
  await expect(page.getByText("Master approved")).toBeVisible();
});
