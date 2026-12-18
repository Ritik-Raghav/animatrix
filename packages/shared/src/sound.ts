import { z } from "zod";

/*
 * Step 7, Sound (PLAYBOOK sections 3, 6 and 11). Music and effects come from the creator's library (their
 * video-studio sounds, licences recorded), effects the Sound model synthesises itself, and new picks it shortlists:
 * the creator checks each page (not Content ID registered, not AI-generated), downloads it and adds it. The mix
 * follows video-studio's mix.py: narration first, music 18–22 dB under the voice, −14 LUFS, at most −1 dBTP.
 */

/** Licences, as PLAYBOOK section 6 allows them for monetised YouTube. */
export const LICENCES = {
  pixabay: { label: "Pixabay Content License", allowed: true, attribution: false },
  "youtube-audio-library": { label: "YouTube Audio Library", allowed: true, attribution: false },
  cc0: { label: "CC0 (public domain)", allowed: true, attribution: false },
  "cc-by": { label: "CC BY", allowed: true, attribution: true },
  sonniss: { label: "Sonniss GDC bundle", allowed: true, attribution: false },
  uppbeat: { label: "Uppbeat (free tier)", allowed: true, attribution: true },
  own: { label: "Our own synthesis", allowed: true, attribution: false },
  "cc-by-nc": { label: "CC BY-NC (non-commercial)", allowed: false, attribution: true },
  bbc: { label: "BBC Sound Effects (non-commercial)", allowed: false, attribution: true },
  unknown: { label: "Unknown licence", allowed: false, attribution: false },
} as const;
export type LicenceId = keyof typeof LICENCES;
export const licenceId = z.enum(Object.keys(LICENCES) as [LicenceId, ...LicenceId[]]);

export const soundCreditSchema = z.object({
  title: z.string().trim().max(200),
  creator: z.string().trim().max(120),
  page: z.string().trim().max(500),
  licence: licenceId,
  /** The credit line a CC BY or YouTube Audio Library track asks for. */
  attribution: z.string().trim().max(500).default(""),
});
export type SoundCredit = z.infer<typeof soundCreditSchema>;

/** Why a sound can't be used, or null when it can (F17-T01, F17-T02). */
export function licenceProblem(credit: Pick<SoundCredit, "licence" | "attribution">) {
  const rule = LICENCES[credit.licence];
  if (!rule.allowed) return `${rule.label} isn't allowed on a monetised video.`;
  if (rule.attribution && !credit.attribution.trim())
    return `${rule.label} needs the credit line it asks for.`;
  return null;
}

/** The description's credits: every used sound that isn't our own, once, music first (F17-T08). */
export function creditsText(used: { kind: "music" | "sfx"; credit: SoundCredit }[]) {
  const seen = new Set<string>();
  const lines = (kind: "music" | "sfx") =>
    used
      .filter((u) => u.kind === kind && u.credit.licence !== "own")
      .filter((u) => {
        const key = u.credit.page || u.credit.title;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((u) =>
        u.credit.attribution
          ? u.credit.attribution
          : `${u.credit.title} by ${u.credit.creator} (${LICENCES[u.credit.licence].label})${u.credit.page ? ` ${u.credit.page}` : ""}`,
      );
  const music = lines("music"),
    sfx = lines("sfx");
  return [
    ...(music.length ? ["Music:", ...music] : []),
    ...(sfx.length ? [...(music.length ? [""] : []), "Sound effects:", ...sfx] : []),
  ].join("\n");
}

/** A library sound's record (Asset.meta for audio). */
export const soundAssetMetaSchema = z.object({
  role: z.enum(["music", "sfx"]),
  /** The name cue sheets use: letters, digits and dashes. */
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  duration: z.number().nonnegative().nullable().default(null),
  /** Measurements for placement (onset, peak, loudness; a music map for tracks), filled in when measured. */
  measure: z.record(z.string(), z.unknown()).default({}),
  /** Vocals found in a music track (tools/music_vocals.py), and what was heard. */
  vocals: z.object({ found: z.boolean(), heard: z.string() }).nullable().default(null),
  /** Where it came from in video-studio, when imported. */
  origin: z.string().max(300).default(""),
});
export type SoundAssetMeta = z.infer<typeof soundAssetMetaSchema>;

/** A new sound the model would like: the creator checks the page, downloads and adds it, or skips it. */
export const soundPickSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["music", "sfx"]),
  /** What it's for, in the video's terms. */
  need: z.string().trim().min(1).max(300),
  title: z.string().trim().max(200).default(""),
  creator: z.string().trim().max(120).default(""),
  page: z.url().max(500),
  licence: licenceId.default("pixabay"),
  why: z.string().trim().max(500).default(""),
  state: z.enum(["proposed", "skipped", "added"]),
  assetId: z.uuid().nullable().default(null),
});
export type SoundPick = z.infer<typeof soundPickSchema>;

const comment = z.object({ t: z.number().nonnegative(), text: z.string().trim().min(1).max(1000) });

/** The Sound step's content. */
export const soundSchema = z.object({
  timingId: z.uuid(),
  animationId: z.uuid(),
  /** picks: waiting for the creator's new sounds; mix: a mix to review. */
  stage: z.enum(["picks", "mix"]),
  /** The sound plan: music by act and effects by scene (PLAN.md). */
  plan: z.string().max(30000),
  picks: z.array(soundPickSchema).max(60),
  cues: z.object({ sfx: z.json().nullable(), music: z.json().nullable() }),
  /** Every sound in the mix, with its credit. */
  used: z
    .array(
      z.object({ name: z.string(), kind: z.enum(["music", "sfx"]), credit: soundCreditSchema }),
    )
    .max(1000),
  mix: z
    .object({
      wav: z.string().max(300),
      /** The approved animation's previews joined, with this mix. */
      preview: z.string().max(300).nullable(),
      lufs: z.number(),
      tp: z.number(),
      duration: z.number(),
      masking: z.object({
        sfxClosePct: z.number(),
        musicUnder: z.array(z.number()).default([]),
      }),
      warnings: z.array(z.string().max(300)).max(50),
    })
    .nullable(),
  comments: z.array(comment).max(100),
  summary: z.string().max(6000),
  revision: z.int().nonnegative(),
});
export type Sound = z.infer<typeof soundSchema>;

/** The mix meets the Playbook's targets: −14 ±0.5 LUFS, true peak at most −1 dBTP (F17-T03). */
export const mixOnTarget = (m: Pick<NonNullable<Sound["mix"]>, "lufs" | "tp">) =>
  Math.abs(m.lufs - -14) <= 0.5 && m.tp <= -1;

/** A review may change pick states and comments only. */
export function soundReviewOnly(before: Sound, after: Sound) {
  const fixed = (s: Sound) =>
    JSON.stringify({ ...s, comments: null, picks: s.picks.map((p) => ({ ...p, state: null })) });
  return (
    fixed(before) === fixed(after) &&
    after.picks.every((p, i) => {
      const was = before.picks[i]!;
      // Adding a sound happens through its upload; a review can only skip or restore a pick.
      return p.state === was.state || (p.state !== "added" && was.state !== "added");
    })
  );
}
