import { z } from "zod";
import { pageQuerySchema } from "./projects";
import { LICENCES, licenceProblem, type LicenceId } from "./sound";

/*
 * The library (F24): every sound the studio may use, with its licence and where it's used, and
 * everything the studio has made (narrations, animation renders, masters). Sounds are Asset
 * rows; what the studio made is read from the projects, speeches and animations that own it.
 */

export const LIBRARY_TYPES = ["music", "sfx", "voice", "video"] as const;
export type LibraryType = (typeof LIBRARY_TYPES)[number];
export const LIBRARY_TYPE_LABEL: Record<LibraryType, string> = {
  music: "Music",
  sfx: "Sound effects",
  voice: "Voice",
  video: "Video",
};

const licenceIds = Object.keys(LICENCES) as [LicenceId, ...LicenceId[]];

export const libraryItemSchema = z.object({
  /** An asset id for a sound; "speech:…", "narration:…", "clip:…", "render:…" otherwise. */
  id: z.string(),
  type: z.enum(LIBRARY_TYPES),
  title: z.string(),
  /** Who made it, or what made it ("Text to speech", a project's title). */
  byline: z.string(),
  origin: z.enum(["library", "upload", "speech", "narration", "animation", "render"]),
  duration: z.number().nullable(),
  bytes: z.number().nullable(),
  licence: z
    .object({
      id: z.enum(licenceIds),
      label: z.string(),
      /** Why it can't go on a monetised video, or null when it can. */
      problem: z.string().nullable(),
    })
    .nullable(),
  /** The credit line for a description, for sounds that need one. */
  credit: z.string().nullable(),
  page: z.string().nullable(),
  /** Music with singing in it: the sound designer never uses it. */
  vocals: z.boolean(),
  usedIn: z.array(z.object({ title: z.string(), href: z.string() })),
  /** Plays inline: audio for sounds and voice, video for renders. */
  playUrl: z.string().nullable(),
  downloadUrl: z.string().nullable(),
  /** Where it lives in the studio, for things the studio made. */
  href: z.string().nullable(),
  removable: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type LibraryItem = z.infer<typeof libraryItemSchema>;

/** Search, filters and a page of the library: `?q=rain&type=sfx&licence=attention&page=2`. */
export const libraryQuerySchema = pageQuerySchema.extend({
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  q: z.string().trim().max(200).default(""),
  type: z.enum(["all", ...LIBRARY_TYPES]).default("all"),
  /** A licence id, "attention" (can't go on a monetised video), "studio" (made here) or "". */
  licence: z.string().trim().max(40).default(""),
});
export type LibraryQuery = z.input<typeof libraryQuerySchema>;

export const libraryViewSchema = z.object({
  /** One page of what matches, newest first. */
  items: z.array(libraryItemSchema),
  /** What matches, across all pages. */
  total: z.number().int().default(0),
  /** Everything in the library, whatever the filters. */
  all: z.number().int().default(0),
  /** What matches, by type, for the summary line. */
  counts: z.record(z.enum(LIBRARY_TYPES), z.number().int()).default({ music: 0, sfx: 0, voice: 0, video: 0 }), // prettier-ignore
  /** Licences anything in the library has, for the filter menu. */
  licences: z.array(z.object({ id: z.string(), label: z.string() })).default([]),
});
export type LibraryView = z.infer<typeof libraryViewSchema>;

/** Filters, counts and pages the whole library (newest first) into what the page shows. */
export function pageLibrary(all: LibraryItem[], raw: LibraryQuery = {}): LibraryView {
  const { page, pageSize, q, type, licence } = libraryQuerySchema.parse(raw);
  const text = q.toLowerCase();
  const matching = all.filter(
    (i) =>
      (type === "all" || i.type === type) &&
      (!licence ||
        (licence === "attention"
          ? Boolean(i.licence?.problem || i.vocals)
          : licence === "studio"
            ? !i.licence
            : i.licence?.id === licence)) &&
      (!text || `${i.title} ${i.byline} ${i.licence?.label ?? ""}`.toLowerCase().includes(text)),
  );
  const counts = { music: 0, sfx: 0, voice: 0, video: 0 };
  for (const i of matching) counts[i.type]++;
  const licences = new Map(all.flatMap((i) => (i.licence ? [[i.licence.id, i.licence.label] as const] : []))); // prettier-ignore
  return {
    items: matching.slice((page - 1) * pageSize, page * pageSize),
    total: matching.length,
    all: all.length,
    counts,
    licences: [...licences].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label)), // prettier-ignore
  };
}

/** A sound the creator adds, sent as query parameters beside the raw file. */
export const addSoundQuerySchema = z
  .object({
    role: z.enum(["music", "sfx"]),
    title: z.string().trim().min(1, "Give the sound a title.").max(200),
    creator: z.string().trim().max(120).default(""),
    page: z
      .string()
      .trim()
      .max(500)
      .refine(
        (v) => !v || /^https:\/\/\S+$/.test(v),
        "Use the sound’s https:// page, or leave it empty.",
      )
      .default(""),
    licence: z.enum(licenceIds),
    attribution: z.string().trim().max(500).default(""),
    /** The creator checked the page isn't Content ID registered or AI-generated. */
    checked: z.enum(["1"]).optional(),
  })
  .superRefine((v, ctx) => {
    const problem = licenceProblem(v);
    if (problem) ctx.addIssue({ code: "custom", path: ["licence"], message: problem });
    if (v.licence !== "own" && !v.page)
      ctx.addIssue({ code: "custom", path: ["page"], message: "Add the page the sound came from, so its licence can be checked." }); // prettier-ignore
    if (v.licence !== "own" && v.checked !== "1")
      ctx.addIssue({ code: "custom", path: ["checked"], message: "Confirm the page isn’t Content ID registered or AI-generated." }); // prettier-ignore
  });
export type AddSoundQuery = z.input<typeof addSoundQuerySchema>;
