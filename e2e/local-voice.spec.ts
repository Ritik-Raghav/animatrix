import { expect, test } from "@playwright/test";
import { localVoice, stubLocalVoice } from "./qa-stubs/local-voice";
import voice from "./qa-stubs/voice";

const L = "**/api/v1/workspaces/current/voice/local";

test("Local voice: see what this computer needs, install it and watch the progress", async ({
  page,
}) => {
  await voice(page);
  let installed = false;
  await page.route(L, (route) => route.fulfill({ json: localVoice(installed ? "installing" : "install") })); // prettier-ignore
  await page.route(`${L}/install`, (route) => {
    installed = true;
    return route.fulfill({ status: 202, json: localVoice("installing") });
  });
  await page.goto("/providers?tab=voice");

  const panel = page.getByRole("region", { name: "Local voice" });
  await expect(panel).toContainText("RTX 3050 6GB Laptop GPU, 6 GB of graphics memory.");
  const parts = panel.getByRole("table", { name: "Local voice parts" }).getByRole("row");
  await expect(parts).toHaveCount(3);
  await expect(parts.nth(1)).toContainText("Apache 2.0 licence");
  await expect(parts.nth(1)).toContainText("To download");
  await expect(panel).toContainText("Nothing downloads until you press Install.");
  await panel.getByRole("button", { name: "Install, about 13.5 GB" }).click();
  await expect(panel.getByRole("progressbar", { name: "Local voice install progress" })).toHaveAttribute("aria-valuenow", "34"); // prettier-ignore
  await expect(panel).toContainText("Downloading PyTorch with CUDA");
  await expect(panel.getByRole("button", { name: "Cancel" })).toBeVisible();
});

test("Local voice: a computer without an NVIDIA card is pointed at a cloud voice", async ({
  page,
}) => {
  await voice(page);
  await stubLocalVoice(page, "cloud");
  await page.goto("/providers?tab=voice");
  const panel = page.getByRole("region", { name: "Local voice" });
  await expect(panel).toContainText("Use ElevenLabs or OpenAI instead.");
  await expect(panel.getByRole("button", { name: /Install/ })).toHaveCount(0);
});

test("Local voice: a failed install explains itself; a finished one can be removed", async ({
  page,
}) => {
  await voice(page);
  await stubLocalVoice(page, "failed");
  await page.goto("/providers?tab=voice");
  const panel = page.getByRole("region", { name: "Local voice" });
  await expect(panel.getByRole("alert")).toContainText("ConnectionError");
  await expect(panel.getByRole("button", { name: "Install again" })).toBeVisible();

  await page.unroute(L);
  let removed = false;
  await page.route(L, (route) => {
    if (route.request().method() === "DELETE") {
      removed = true;
      return route.fulfill({ json: localVoice("install") });
    }
    return route.fulfill({ json: localVoice("ready") });
  });
  await page.reload();
  await expect(panel).toContainText("Ready. The voice server starts by itself");
  await panel.getByRole("button", { name: "Remove the local voice" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("about 13.5 GB");
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect.poll(() => removed).toBe(true);
  await expect(panel.getByRole("button", { name: "Install, about 13.5 GB" })).toBeVisible();
});
