import { expect, test } from "@playwright/test";
import stub, { GLASS, nid, notificationList } from "./qa-stubs/notifications";

test("F25-T03: the bell lists notifications, opens one and marks them read", async ({ page }) => {
  await stub(page);
  await page.goto("/");
  const bell = page.getByRole("button", { name: "Notifications, 2 unread" });
  await expect(bell).toBeVisible();
  await bell.click();

  const panel = page.getByRole("dialog", { name: "Notifications" });
  const rows = panel.getByRole("listitem");
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText("Script ready for review");
  await expect(rows.first()).toContainText("Why Can You See Through Glass?");
  await expect(rows.first()).toContainText("4 min");
  await expect(rows.nth(1)).toContainText("The renderer ran out of memory");

  // Opening one marks it read and goes to the step's review.
  await rows.first().getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/projects/${GLASS}\\?step=script$`));
  await expect(panel).toBeHidden();
  await expect(page.getByRole("button", { name: "Notifications, 1 unread" })).toBeVisible();

  await page.getByRole("button", { name: "Notifications, 1 unread" }).click();
  await panel.getByRole("button", { name: "Mark all read" }).click();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Mark all read" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeFocused();
});

test("F25-T03: an empty bell says what will arrive there", async ({ page }) => {
  await stub(page, []);
  await page.goto("/");
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await expect(panel).toContainText("Nothing yet");
  await expect(panel.getByRole("button", { name: "Mark all read" })).toBeDisabled();
  await panel.getByRole("link", { name: "Notification settings" }).click();
  await expect(page).toHaveURL(/\/settings#notifications$/);
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
});

test("F25-T01: a live notification pops up once and lands in the bell", async ({ page }) => {
  const list = notificationList().map((n) => ({ ...n, read: true }));
  await stub(page, list);
  const fresh = {
    id: nid(50),
    kind: "render",
    title: "Render finished",
    subject: "Why Can You See Through Glass?",
    detail: null,
    projectId: GLASS,
    step: "render",
    clipId: null,
    speechId: null,
    createdAt: new Date().toISOString(),
    read: false,
  };
  // The stream ends after one event, so the browser reconnects and gets it again: it must
  // still pop up only once.
  await page.route("**/api/v1/workspaces/current/events", (route) =>
    route.fulfill({
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
      body: `retry: 200\n\nid: 1-0\ndata: ${JSON.stringify({ type: "notification", notification: fresh })}\n\n`,
    }),
  );
  await page.goto("/");
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Render finished" });
  await expect(toast).toHaveCount(1);
  await expect(toast).toContainText("Why Can You See Through Glass?");
  await page.waitForTimeout(800);
  await expect(toast).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Notifications, 1 unread" })).toBeVisible();

  await toast.getByRole("button", { name: "Review" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${GLASS}\\?step=render$`));
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
});

test("F25-T02: alert choices and quiet hours are kept in this browser", async ({ page }) => {
  await stub(page, []);
  await page.goto("/settings#notifications");
  const section = page.getByRole("region", { name: "Notifications" });
  const failed = section.getByRole("checkbox", { name: "Job failed" });
  await expect(failed).toBeChecked();
  await failed.click();
  await expect(failed).not.toBeChecked();

  const quiet = section.getByRole("checkbox", { name: "Quiet hours" });
  const from = section.getByLabel("From");
  await expect(from).toBeDisabled();
  await quiet.click();
  await expect(from).toBeEnabled();
  await from.fill("23:30");

  await page.reload();
  await expect(section.getByRole("checkbox", { name: "Job failed" })).not.toBeChecked();
  await expect(section.getByRole("checkbox", { name: "Quiet hours" })).toBeChecked();
  await expect(section.getByLabel("From")).toHaveValue("23:30");
  await expect(section.getByLabel("to", { exact: true })).toHaveValue("08:00");
});
