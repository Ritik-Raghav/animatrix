import type { Page } from "@playwright/test";

/** A data folder with a big project, animations, speeches, the Library and leftovers. Route: /storage */
const W = "/api/v1/workspaces/current/storage";
const MB = 1_000_000;
const id = (n: number) => `0190dddd-0000-7000-8000-${String(n).padStart(12, "0")}`;

export function storageItems(extra = 0) {
  const items = [
    { kind: "project", id: id(901), title: "Why Can You See Through Glass?", href: `/projects/${id(901)}`, bytes: 501 * MB, parts: [{ label: "Voice", bytes: 60 * MB }, { label: "Animation", bytes: 176 * MB }, { label: "Sound", bytes: 39 * MB }, { label: "Renders", bytes: 226 * MB }] }, // prettier-ignore
    { kind: "animation", id: id(902), title: "Light from the Sun is eight minutes old", href: `/animation/${id(902)}`, bytes: 228 * MB, parts: [] }, // prettier-ignore
    { kind: "speech", id: id(903), title: "The sky turned a soft shade of purple", href: `/speech/${id(903)}`, bytes: 13 * MB, parts: [] }, // prettier-ignore
    { kind: "project", id: id(904), title: "The Clam That Counted Dinosaur Days", href: `/projects/${id(904)}`, bytes: 0, parts: [] }, // prettier-ignore
  ];
  for (let n = 0; n < extra; n++)
    items.push({ kind: "speech", id: id(1000 + n), title: `Voiceover ${String(n + 1).padStart(2, "0")}`, href: `/speech/${id(1000 + n)}`, bytes: (extra - n) * 100_000, parts: [] }); // prettier-ignore
  return items;
}

export function storageView(items = storageItems(), leftovers = 312 * MB, page = 1, pageSize = 20) {
  const categories = [
    { id: "projects", bytes: 501 * MB },
    { id: "animations", bytes: 228 * MB },
    { id: "speech", bytes: 13 * MB },
    { id: "library", bytes: 320 * MB },
    { id: "voice", bytes: 5_400 * MB },
    { id: "leftovers", bytes: leftovers },
    { id: "other", bytes: 0 },
  ];
  return {
    folder: "/home/creator/animatrix/.data",
    disk: { free: 13_900 * MB, size: 116_000 * MB },
    used: categories.reduce((n, c) => n + c.bytes, 0),
    categories,
    leftovers: { bytes: leftovers, folders: leftovers ? 3 : 0, files: leftovers ? 5 : 0 },
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total: items.length,
  };
}

export default async function stub(page: Page, items = storageItems()) {
  let leftovers = 312 * MB;
  let list = items;
  await page.route("**/api/v1/workspaces/current/events", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: "retry: 60000\n\n" }),
  );
  await page.route(new RegExp(`${W}(\\?.*)?$`), (route) => {
    const url = new URL(route.request().url());
    const n = Number(url.searchParams.get("page") ?? 1);
    const size = Number(url.searchParams.get("pageSize") ?? 20);
    return route.fulfill({ json: storageView(list, leftovers, n, size) });
  });
  await page.route(`**${W}/clean`, (route) => {
    const freedBytes = leftovers;
    leftovers = 0;
    return route.fulfill({ json: { freedBytes } });
  });
  // Deleting an item from this page uses the item's own endpoint.
  await page.route(/\/api\/v1\/workspaces\/current\/(projects|clips|speech)\/[^/?]+$/, (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    const gone = route.request().url().split("/").at(-1);
    const item = list.find((i) => i.id === gone);
    list = list.filter((i) => i.id !== gone);
    return route.fulfill({ json: { freedBytes: item?.bytes ?? 0 } });
  });
}
