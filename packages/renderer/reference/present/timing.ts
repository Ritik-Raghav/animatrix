// Audio-first timing for "You've Never Seen the Present" (video 4).
// The locked narration (timeline.json, v4 audio lock) is the master clock: every line plays at a frame computed here,
// and every visual cue is "the frame where word X of line Y is spoken" (W). Never time to fixed seconds.
import timeline from '../../../../videos/never-seen-the-present/timeline.json';

export const FPS = 60;

type Word = {w: string; s: number; e: number};
type RawLine = {id: string; para?: string; section: string; text: string; duration: number; words: Word[]};

const LEAD_IN = 0.8; // s of picture before the first word
const GAP_LINE = 0.35; // natural pause between lines (as in the review narration)
const GAP_SECTION = 0.9; // pause between sections
const TAIL = 10.5; // s after the outro line (s97, 10.0 s): the end screen runs about 20 s, YouTube's maximum

/**
 * Extra time after a line (s). The narration keeps its natural rhythm (user, 2026-12-01); silence is added only for
 * the live demos (the script's "Hold N s", so viewers can try them) and a few big reveals. Elsewhere a visual that
 * needs more time runs on into the next line.
 */
export const EXTRA_AFTER: Record<string, number> = {
  // demo holds (script.md "Hold N s")
  s12: 4.0, // demo 1: read the words beside the dot
  s16: 6.0, // demo 2: the shapes change colour
  s24: 3.0, // demo 3: the mirror
  s29: 2.0, // blink, right now
  s33: 6.0, // demo 4: the blobs fade
  s37: 6.0, // demo 5: the blind spot
  s51: 2.0, // clap your hands
  s57: 4.0, // demo 7: the TV clap, sound slid early then late
  s62: 3.0, // demo 6: the flash-lag
  s65: 4.0, // demo 8: colour phi
  s81: 4.0, // demo 9: the two squares
  // reveals
  s82: 0.8, // "They're exactly the same colour."
  s91: 1.0, // "It's your brain's best guess."
  s96: 0.8, // "…reached you a moment late, retouched by your brain."
};

/** The title card after the hook (about 1 s, PLAYBOOK section 7). */
export const STING = {after: 's04', seconds: 1.2};

export type Line = RawLine & {start: number; end: number; startF: number; endF: number};

const raw = (timeline as {lines: RawLine[]}).lines;

const build = () => {
  let t = LEAD_IN;
  const lines: Line[] = [];
  let sting = {startF: 0, endF: 0};
  raw.forEach((l, i) => {
    if (i > 0) {
      const prev = raw[i - 1];
      // lines cut from the same paragraph take already contain their natural pause → no added gap
      t += prev.para && prev.para === l.para ? 0 : prev.section === l.section ? GAP_LINE : GAP_SECTION;
      t += EXTRA_AFTER[prev.id] ?? 0;
      if (prev.id === STING.after) {
        sting = {startF: Math.round(t * FPS), endF: Math.round((t + STING.seconds) * FPS)};
        t += STING.seconds;
      }
    }
    lines.push({...l, start: t, end: t + l.duration, startF: Math.round(t * FPS), endF: Math.round((t + l.duration) * FPS)});
    t += l.duration;
  });
  return {lines, sting, total: Math.round((t + TAIL) * FPS)};
};

const BUILT = build();
export const LINES = BUILT.lines;
export const STING_F = BUILT.sting;
export const TOTAL_FRAMES = BUILT.total;
const BY_ID = Object.fromEntries(LINES.map((l) => [l.id, l]));

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9'-]/g, '');

export const line = (id: string): Line => {
  const l = BY_ID[id];
  if (!l) throw new Error(`Unknown line ${id}`);
  return l;
};

/** Frame where line `id` starts (+ offset seconds). */
export const L = (id: string, offset = 0) => Math.round((line(id).start + offset) * FPS);
/** Frame where line `id` ends (+ offset seconds). */
export const LE = (id: string, offset = 0) => Math.round((line(id).end + offset) * FPS);

/** Frame where the `nth` occurrence of `word` in line `id` starts, leading the sound by `lead` s (an editor's cut). */
export const W = (id: string, word: string, nth = 1, lead = 0.05) => {
  const l = line(id);
  const hits = l.words.filter((w) => norm(w.w) === norm(word));
  const w = hits[nth - 1];
  if (!w) throw new Error(`Word "${word}" #${nth} not found in ${id}: ${l.text}`);
  return Math.round((l.start + w.s - lead) * FPS);
};

/** Frame where the `nth` occurrence of `word` in line `id` ends. */
export const WE = (id: string, word: string, nth = 1) => {
  const l = line(id);
  const w = l.words.filter((x) => norm(x.w) === norm(word))[nth - 1];
  if (!w) throw new Error(`Word "${word}" #${nth} not found in ${id}`);
  return Math.round((l.start + w.e) * FPS);
};

export const sec = (s: number) => Math.round(s * FPS);
