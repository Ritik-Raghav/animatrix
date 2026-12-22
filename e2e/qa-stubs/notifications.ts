import type { Page } from "@playwright/test";

/**
 * The bell with five notifications, two unread, and an empty live stream. Open it with
 * QA_CLICK="Notifications" in `bun run qa:visual`.
 */
const W = "/api/v1/workspaces/current";
export const nid = (n: number) => `0190eeee-0000-7000-8000-${String(n).padStart(12, "0")}`;
export const GLASS = nid(901);

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const base = { detail: null, projectId: null, step: null, clipId: null, speechId: null };

export function notificationList() {
  return [
    { ...base, id: nid(1), kind: "checkpoint", title: "Script ready for review", subject: "Why Can You See Through Glass?", projectId: GLASS, step: "script", createdAt: ago(4), read: false }, // prettier-ignore
    { ...base, id: nid(2), kind: "failed", title: "Animation failed", subject: "Light from the Sun is eight minutes old", detail: "The renderer ran out of memory on frame 1,204. Close other apps and run the batch again.", clipId: nid(902), createdAt: ago(38), read: false }, // prettier-ignore
    { ...base, id: nid(3), kind: "render", title: "Render finished", subject: "The Clam That Counted Dinosaur Days", projectId: nid(904), step: "render", createdAt: ago(60 * 5), read: true }, // prettier-ignore
    { ...base, id: nid(4), kind: "finished", title: "Speech ready", subject: "The sky turned a soft shade of purple", speechId: nid(903), createdAt: ago(60 * 26), read: true }, // prettier-ignore
    { ...base, id: nid(5), kind: "checkpoint", title: "Pitches ready for review", subject: "Why Can You See Through Glass?", projectId: GLASS, step: "pitches", createdAt: ago(60 * 24 * 4), read: true }, // prettier-ignore
  ];
}

export default async function stub(page: Page, list = notificationList()) {
  await page.route(`**${W}/notifications`, (route) =>
    route.fulfill({
      json: { notifications: list, unread: list.filter((n) => !n.read).length },
    }),
  );
  await page.route(`**${W}/notifications/read`, (route) => {
    const ids = (route.request().postDataJSON() as { ids?: string[] }).ids;
    for (const n of list) if (!ids || ids.includes(n.id)) n.read = true;
    return route.fulfill({ json: { unread: list.filter((n) => !n.read).length } });
  });
}
