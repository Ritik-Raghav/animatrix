import { readFileSync } from "node:fs";
import { libraryItemSchema, pageLibrary } from "../../packages/shared/src/library.ts";
import type { Page } from "@playwright/test";

/** A library with music, effects, a flagged track, a narration and a master. Route: /assets */
const W = "/api/v1/workspaces/current";
const audio = readFileSync(new URL("../fixtures/preview.mp4", import.meta.url));
const at = (days: number) => new Date(Date.UTC(2026, 11, 18 - days, 10)).toISOString();
const PROJECT = "0190dddd-0000-7000-8000-000000000001";

const sound = (
  n: number,
  type: "music" | "sfx",
  title: string,
  creator: string,
  licence: { id: string; label: string; problem: string | null },
  duration: number,
  extra: Record<string, unknown> = {},
) => {
  const id = `0190dddd-0000-7000-8000-0000000003${String(n).padStart(2, "0")}`;
  return {
    id,
    type,
    title,
    byline: creator,
    origin: "library",
    duration,
    bytes: Math.round(duration * 32_000),
    licence,
    credit: licence.id === "own" ? null : `${title} by ${creator} (${licence.label})`,
    page:
      licence.id === "own"
        ? null
        : `https://pixabay.com/music/${title.toLowerCase().replace(/\W+/g, "-")}/`,
    vocals: false,
    usedIn: [],
    playUrl: `${W}/library/sounds/${id}/file`,
    downloadUrl: `${W}/library/sounds/${id}/file?download=1`,
    href: null,
    removable: true,
    createdAt: at(n),
    ...extra,
  };
};
const PIXABAY = { id: "pixabay", label: "Pixabay Content License", problem: null };
const OWN = { id: "own", label: "Our own synthesis", problem: null };

export function libraryItems() {
  return [
    {
      id: `narration:${PROJECT}`,
      type: "voice",
      title: "Why Can You See Through Glass?: narration",
      byline: "Aiden",
      origin: "narration",
      duration: 52.4,
      bytes: null,
      licence: null,
      credit: null,
      page: null,
      vocals: false,
      usedIn: [
        { title: "Why Can You See Through Glass?", href: `/projects/${PROJECT}?step=voice` },
      ],
      playUrl: `${W}/projects/${PROJECT}/voice/audio/narration.mp3`,
      downloadUrl: `${W}/projects/${PROJECT}/voice/audio/narration.wav`,
      href: `/projects/${PROJECT}?step=voice`,
      removable: false,
      createdAt: at(0),
    },
    {
      id: `render:${PROJECT}`,
      type: "video",
      title: "Why Can You See Through Glass?: master",
      byline: "2160 × 3840, 60 fps",
      origin: "render",
      duration: 53.1,
      bytes: 412_000_000,
      licence: null,
      credit: null,
      page: null,
      vocals: false,
      usedIn: [
        { title: "Why Can You See Through Glass?", href: `/projects/${PROJECT}?step=render` },
      ],
      playUrl: `${W}/projects/${PROJECT}/render/media/proxy.mp4`,
      downloadUrl: `${W}/projects/${PROJECT}/render/media/master.mp4?download=1`,
      href: `/projects/${PROJECT}?step=render`,
      removable: false,
      createdAt: at(0),
    },
    sound(1, "music", "Mysterious Night", "BusinessStar", PIXABAY, 148.2, {
      usedIn: [
        { title: "Why Can You See Through Glass?", href: `/projects/${PROJECT}?step=sound` },
      ],
      removable: false,
    }),
    sound(2, "music", "Emotional Piano", "AtlasAudio", PIXABAY, 121.6),
    sound(3, "music", "Summer Pop Vocal", "PopStudio", PIXABAY, 95, { vocals: true }),
    sound(4, "music", "Night Drive", "Unknown uploader", { id: "cc-by", label: "CC BY", problem: "CC BY needs the credit line it asks for." }, 132.4), // prettier-ignore
    sound(5, "sfx", "Whoosh Cinematic", "LordSonny", PIXABAY, 3.03, {
      usedIn: [
        { title: "Why Can You See Through Glass?", href: `/projects/${PROJECT}?step=sound` },
      ],
      removable: false,
    }),
    sound(6, "sfx", "glass-ping", "The Numb Neuron", OWN, 0.8),
    sound(7, "sfx", "Soft Riser", "SoundReality", PIXABAY, 6.4),
    sound(8, "sfx", "tick", "The Numb Neuron", OWN, 0.12),
  ];
}

/** The library plus 120 more effects, to page through (QA_LIBRARY=large). */
export function largeLibrary() {
  const extra = Array.from({ length: 120 }, (_, i) =>
    sound(10 + (i % 80), "sfx", `Foley ${String(i + 1).padStart(3, "0")}`, "SoundReality", PIXABAY, 1 + (i % 9), {
      id: `0190dddd-0000-7000-8000-${String(900000000000 + i)}`,
      createdAt: at(30 + i),
    }),
  ); // prettier-ignore
  return [...libraryItems(), ...extra];
}

export default async function stub(
  page: Page,
  items = process.env.QA_LIBRARY === "large" ? largeLibrary() : libraryItems(),
) {
  await page.route("**/api/v1/workspaces/current/events", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: "retry: 60000\n\n" }),
  );
  // Filters and pages like the API, from the same function.
  await page.route(new RegExp(`${W}/library(\\?.*)?$`), (route) => {
    const params = Object.fromEntries(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: pageLibrary(libraryItemSchema.array().parse(items), params) });
  });
  await page.route(/\/(library\/sounds\/[^/]+\/file|voice\/audio|render\/media)/, (route) =>
    route.fulfill({ status: 200, contentType: "audio/mp4", body: audio }),
  );
}
