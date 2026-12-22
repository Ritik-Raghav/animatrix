import { z } from "zod";
import type { Timeline } from "./timeline";
import { creditsText, type SoundCredit } from "./sound";

const line = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\r\n<>]+$/);
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const shape = z.object({
  kind: z.enum(["oval", "box", "polygon"]),
  fill: colour,
  points: z.array(z.number().min(0).max(720)).min(4).max(80),
});
export const publishingDraftSchema = z.object({
  titles: z
    .array(z.object({ title: line, reason: z.string().min(1).max(400) }))
    .min(5)
    .max(10),
  intro: z.string().trim().min(1).max(1500),
  hashtags: z.string().max(250),
  chapters: z.array(z.object({ line: z.int().positive(), label: line })).max(80),
  numbers: z.array(z.object({ spoken: line, display: line })).max(200),
  thumbnails: z
    .array(
      z.object({
        words: line.max(24),
        sky: colour,
        accent: colour,
        shapes: z.array(shape).min(3).max(80),
      }),
    )
    .length(3),
});
export const publishingSchema = publishingDraftSchema
  .extend({
    renderId: z.uuid(),
    /** What the cover art sits on: a field of stars, or plain colour. */
    backdrop: z.enum(["stars", "plain"]).default("stars"),
    /** The video is about AI, so its description may name it (never as how it was made). */
    aboutAi: z.boolean().default(false),
    titleIndex: z.int().min(0).max(9),
    thumbnailIndex: z.int().min(0).max(2),
    idea: z.string().max(300),
    subscribe: line.or(z.literal("")),
    zone: z.string().max(80),
  })
  .refine(
    (k) => !!k.titles[k.titleIndex] && k.thumbnails.every((t) => t.words.split(/\s+/).length <= 3),
    "Choose a title and use one to three words per cover.",
  );
export type PublishingKit = z.infer<typeof publishingSchema>;
export function stampChapter(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

type Lines = Pick<Timeline, "lines">;
export function chapterList(
  lines: { start: number }[],
  duration: number,
  proposed: PublishingKit["chapters"],
) {
  const chapters: { at: number; label: string }[] = [];
  for (const c of [...proposed].sort((a, b) => a.line - b.line)) {
    const l = lines[c.line - 1];
    if (!l) continue;
    const at = chapters.length ? Math.floor(l.start) : 0;
    if (at - (chapters.at(-1)?.at ?? -10) >= 10 && duration - at >= 10)
      chapters.push({ at, label: c.label });
  }
  return chapters.length >= 3 ? chapters : [];
}
const AI = /\b(?:AI|artificial intelligence)\b/i;
/** "This video was made with AI" and the like: never said, even in a video about AI. */
const MADE_WITH_AI =
  /\b(?:this|our)\s+(?:video|short|narration|voice|animation|script)\b[^.\n]{0,40}\b(?:made|created|generated|written|voiced|narrated|animated|produced)\b[^.\n]{0,20}\b(?:AI|artificial intelligence)\b/i;
/** Whether a video is about AI, from what the creator asked for. */
export const isAboutAi = (text: string) =>
  AI.test(text) || /\b(?:machine learning|neural networks?|language models?|chatbots?|chatgpt|llms?)\b/i.test(text); // prettier-ignore
export function descriptionProblem(text: string, aboutAi = false) {
  return (
    /[<>]|^\s*(?:sources?|references?|fact notes?)\s*:?(\s|$)/im.test(text) ||
    (aboutAi ? MADE_WITH_AI : AI).test(text) ||
    text.length > 5000
  );
}
const clock = (ms: number) => new Date(ms).toISOString().slice(11, 23);
export function captions({ lines }: Lines, map: PublishingKit["numbers"]) {
  const cues: { start: number; end: number; text: string }[] = [];
  const key = (s: string) =>
    s
      .toLowerCase()
      .replaceAll("’", "'")
      .replace(/[^\p{L}\d'-]/gu, "");
  const phrases = map
    .filter((m) => m.spoken.trim() && m.display.trim())
    .map((m) => ({ words: m.spoken.trim().split(/\s+/).map(key), display: m.display.trim() }))
    .sort((a, b) => b.words.length - a.words.length);
  // Match the studio's two-row breaks, preferring punctuation and balanced lengths.
  function wrap(text: string) {
    if (text.length <= 42) return text;
    let best = Infinity,
      cut = 0;
    for (let i = Math.max(1, text.length - 43); i <= 42; i++) {
      if (text[i] !== " " || /\d[.,%]*$/.test(text.slice(0, i))) continue;
      const score = Math.abs(i * 2 + 1 - text.length) + (/[,;:.!?]/.test(text[i - 1]!) ? 0 : 10);
      if (score < best) {
        best = score;
        cut = i;
      }
    }
    return cut ? text.slice(0, cut) + "\n" + text.slice(cut + 1) : null;
  }
  for (const l of lines) {
    const words = l.text.trim().split(/\s+/).filter(Boolean);
    const tokens: typeof cues = [];
    const start = l.words[0]?.s ?? 0,
      end = l.words.at(-1)?.e ?? l.duration;
    const at = (i: number) => start + ((end - start) * i) / words.length;
    for (let i = 0; i < words.length;) {
      const match = phrases.find((m) =>
        m.words.every((w, j) => !!w && key(words[i + j] ?? "") === w),
      );
      const next = i + (match?.words.length ?? 1);
      const display = match
        ? match.display + (words[next - 1]!.match(/[.,;:?!]+$/)?.[0] ?? "")
        : words[i]!;
      const exact = l.words.length === words.length;
      const a = exact ? l.words[i]!.s : at(i),
        b = exact ? l.words[next - 1]!.e : at(next);
      const parts = display.match(/.{1,42}/g) ?? [];
      const ms = (n: number) => Math.round(1000 * (l.start + a + ((b - a) * n) / parts.length));
      parts.forEach((text, n) => tokens.push({ text, start: ms(n), end: ms(n + 1) }));
      i = next;
    }
    for (let i = 0; i < tokens.length;) {
      const first = tokens[i]!;
      let text = first.text,
        j = i + 1;
      while (j < tokens.length) {
        const token = tokens[j]!;
        const longer = text + " " + token.text;
        if (
          token.end - first.start > 6000 ||
          !wrap(longer) ||
          (/[.?!]$/.test(text) && text.length >= 30)
        )
          break;
        text = longer;
        j++;
      }
      // A greedy break can leave only the last word flashing by. When the rest
      // fits in one cue, share the line across both, preferring a natural pause.
      const tail = tokens.at(-1)!;
      if (
        j < tokens.length &&
        !/[.?!]$/.test(text) &&
        (tail.end - tokens[j]!.start < 1000 || tokens.length - j < 3)
      ) {
        const boundary = j;
        let best = Infinity;
        for (let k = i + 1; k <= boundary; k++) {
          const left = tokens
            .slice(i, k)
            .map((t) => t.text)
            .join(" ");
          const right = tokens
            .slice(k)
            .map((t) => t.text)
            .join(" ");
          const span = tail.end - tokens[k]!.start;
          if (
            span > 6000 ||
            span < 1000 ||
            tokens[k]!.start - first.start < 1000 ||
            /\d[.,%]*$/.test(left) ||
            !wrap(left) ||
            !wrap(right)
          )
            continue;
          const score = Math.abs(left.length - right.length) + (/[,:;.?!]$/.test(left) ? 0 : 18);
          if (score < best) {
            best = score;
            j = k;
            text = left;
          }
        }
      }
      while (j > i + 1 && j < tokens.length && /\d[.,%]*$/.test(text)) {
        j--;
        text = tokens
          .slice(i, j)
          .map((t) => t.text)
          .join(" ");
      }
      const last = tokens[j - 1]!;
      cues.push({ start: first.start, end: last.end, text: wrap(text) ?? text });
      i = j;
    }
  }
  const final = lines.at(-1);
  const limit = final ? Math.round(1000 * (final.start + final.duration)) : 0;
  cues.forEach((c, i) => {
    const next = cues[i + 1];
    const until = next ? Math.max(c.end, next.start - 40) : limit;
    c.end = Math.min(until, c.start + 6000, Math.max(c.start + 1000, c.end + 250));
  });
  const format = (vtt: boolean) =>
    cues
      .map((c, i) => {
        const time = (t: number) => (vtt ? clock(t) : clock(t).replace(".", ","));
        return (vtt ? "" : i + 1 + "\n") + time(c.start) + " --> " + time(c.end) + "\n" + c.text;
      })
      .join("\n\n") + "\n";
  return { srt: format(false), vtt: "WEBVTT\n\n" + format(true), cues };
}
export function publishingFiles(
  kit: PublishingKit,
  timing: Lines,
  seconds: number,
  used: { kind: "music" | "sfx"; credit: SoundCredit }[],
) {
  const chapters = chapterList(timing.lines, seconds, kit.chapters);
  const table = chapters.length
    ? ["CHAPTERS", ...chapters.map((c) => stampChapter(c.at) + " " + c.label)].join("\n")
    : "";
  const music = creditsText(used.filter((u) => u.kind === "music" || u.credit.attribution.trim()));
  const description = [kit.intro, table, kit.idea, music, kit.subscribe, kit.hashtags]
    .filter(Boolean)
    .join("\n\n");
  const subs = captions(timing, kit.numbers);
  let validZone = true;
  try {
    new Intl.DateTimeFormat("en", { timeZone: kit.zone });
  } catch {
    validZone = false;
  }
  const problem = !validZone
    ? "Enter a valid audience time zone."
    : descriptionProblem(description, kit.aboutAi)
      ? "Remove AI mentions, source lists or angle brackets and keep the description under 5,000 characters."
      : !subs.cues.length || subs.cues.some((c) => c.end <= c.start)
        ? "Check the caption timings."
        : null;
  return {
    chapters,
    description,
    subs,
    problem,
    files: {
      "title.txt": kit.titles[kit.titleIndex]?.title ?? "",
      "description.txt": description,
      "credits.txt": creditsText(used),
      "captions.en.srt": subs.srt,
      "captions.en.vtt": subs.vtt,
      "caption_numbers.json": JSON.stringify(kit.numbers, null, 2),
      "titles.json": JSON.stringify(kit.titles, null, 2),
      "upload.txt": "Suggested time: 18:00 " + kit.zone,
    },
  };
}
