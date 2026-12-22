/**
 * The script linter: a direct port of video-studio's `tools/script_lint.py` (PLAYBOOK section
 * 12), with the same rules, thresholds, severities and messages. Errors break a rule and the
 * writer fixes them before showing the script; warnings need judgement: fix them or say why not.
 * Neither blocks the creator's approval: they approve or edit, and the script locks. The rules
 * that depend on the kind of video come from `lint-rules.ts`; without them it checks as science.
 */
import { videoSpec, type VideoLength } from "./direction";
import { JOBS, SCIENCE_RULES, type LintRules } from "./lint-rules";
import type { ScriptContent, ScriptSettings } from "./script";

export { JOBS } from "./lint-rules";

// ─── thresholds that hold for every genre (PLAYBOOK section 12) ──────────────────────────────────────
export const HOOK_END_BY = 30.0; // the cold open ends (title card) by this time
export const HOOK_CLEAN_UNTIL = 30.0; // no years, names, definitions or throat-clearing before this
export const SURPRISE_WARN = 45.0;
export const SURPRISE_ERR = 60.0;
export const SENT_WARN = 20;
export const SENT_ERR = 30;
export const AVG_SENT_WARN = 16.0;
export const OUTRO_SECONDS = 20.0; // brand end screen after the last line
export const NAMES_WINDOW = 180.0;
export const LINE_GAP = 0.35;
export const SECTION_GAP = 0.9;
export const DEFAULT_WPM = 152;
export const STING_SECONDS = 1.0; // the title card

const JOB_SET = new Set<string>(JOBS);
const LOOP_JOBS = new Set(["question", "promise", "stakes"]);

const THROAT = [
  "in this video",
  "in today's video",
  "in this episode",
  "today we",
  "today, we",
  "welcome back",
  "welcome to",
  "let's dive",
  "let's get started",
  "before we begin",
  "before we get started",
  "without further ado",
  "first of all",
  "it's important to note",
  "as we all know",
  "have you ever wondered",
  "let's talk about",
];
const DEFINITION = /\b(?:is|are) called\b|\bis defined as\b|\bknown as\b|\brefers to\b/;
const PROMISE =
  /\bby the end\b|\byou'll see\b|\bwe're going to\b|\bwe'll\b|\blet's find out\b|\bto find out\b|\bto understand\b|\bhere's (?:how|why)\b/;
const COMPARE =
  /\b(?:like|than|times|same|enough|equal|equivalent|worth|pace|whole|before|older|younger|bigger|smaller|longer|shorter|taller|wider|heavier|faster|slower|size of|fits?)\b|\bas(?: [\w'-]+){1,3} as\b/;

const N_UNITS = "one two three four five six seven eight nine".split(" ");
const N_TEENS =
  "ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const N_TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const NUMS = new Set([
  ...N_UNITS,
  ...N_TEENS,
  ...N_TENS,
  ..."zero hundred thousand million billion trillion half quarter point oh dozen".split(" "),
]);
const WEAK = new Set(["one", "half", "quarter", "point", "oh", "dozen"]);
const BIG = new Set(["thousand", "million", "billion", "trillion"]);
const YEAR_PART =
  "(?:(?:fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\\s+(?:oh\\s+(?:" +
  N_UNITS.join("|") +
  ")|hundred|" +
  [...N_TEENS, ...N_TENS].join("|") +
  ")\\b|\\b(?:1[5-9]\\d\\d|20\\d\\d)\\b(?!,\\d))";
const YEAR = new RegExp("\\b" + YEAR_PART);
const YEAR_FULL = new RegExp("^" + YEAR_PART + "$");
export const YEAR_OPENER = new RegExp(
  "^(?:(?:and|but|so)\\s+)?(?:(?:back\\s+)?(?:in|by|since|until|around|from|during|after|before)\\s+)?(?:the\\s+)?(?:year\\s+)?" +
    YEAR_PART,
);

/** Names that don't count as names: script_lint's built-ins and video-studio's lint_names_ok.txt. */
export const NAMES_OK = [
  "earth", "sun", "moon", "universe", "milky way", "andromeda", "mercury", "venus", "mars", "jupiter",
  "saturn", "uranus", "neptune", "pluto", "god", "numb neuron",
  "english", "french", "swiss", "scottish", "british", "american", "german", "chinese", "indian",
  "european", "african", "asian", "greek", "roman", "latin",
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
  "november", "december", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "africa", "south africa", "america", "north america", "south america", "antarctica", "arctic", "asia",
  "australia", "europe", "china", "india", "japan", "russia", "spain", "canada", "brazil", "new zealand",
  "pacific ocean", "atlantic ocean", "indian ocean", "pacific", "atlantic", "ocean", "soviet", "celsius",
  "fahrenheit", "kelvin",
]; // prettier-ignore
const I_FORMS = new Set(["i", "i'm", "i'd", "i've", "i'll", "i’m", "i’d", "i’ve", "i’ll"]);
const LEAD_STOP = new Set(
  "the a an in on at by for from to into with without but and so or if when then now here there this that these those every all some our your his her their its my what why how where who which not even just only once as like of after before since until during back".split(
    " ",
  ),
);

export type Finding = {
  id: string;
  /** The line's ID, or "" for a finding about the whole script. */
  lineId: string;
  severity: "error" | "warning";
  /** script_lint's code, such as HOOK-LATE or SURPRISE-GAP. */
  code: string;
  message: string;
  /** Seconds into the video, by the estimate. */
  time: number;
  word?: string;
};

export type ScriptContext = {
  settings: ScriptSettings;
  format: "short" | "explainer";
  length?: VideoLength | undefined;
  /** The genre's rules (`GENRES[genre].lint`); science when left out. */
  rules?: LintRules | undefined;
  /** Words the spell-checker doesn't know (spellcheck.py's findings). */
  misspelled?: string[];
  /** Words the dictionary knows only with a capital: sentence-initial names count only if listed. */
  properNouns?: string[];
  /** Whether to check the 10–14 minute rule (off for hook drafts and fragments). */
  checkLength?: boolean;
  /** Older callers pass these; the linter doesn't use them. */
  facts?: unknown;
  researchVersion?: string;
};

export type ScriptStats = {
  lines: number;
  words: number;
  /** End of the narration, s. */
  end: number;
  /** Narration + demo holds + end screen, s. */
  final: number;
  avg: number;
  surprises: number;
  /** When the hook's claim starts: the genre says which jobs count (science: a surprise). */
  firstSurprise: number | null;
  maxGap: number | null;
  hookEnd: number;
  names: { name: string; time: number; lineId: string }[];
  range: readonly [number, number];
};

type Line = {
  id: string;
  text: string;
  sec: number;
  visual: string;
  jobs: string[];
  hasJob: boolean;
  start: number;
  dur: number;
};

export const lintWords = (text: string) => text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) ?? [];

export const sentences = (text: string) =>
  text.split(/(?<=[.!?])\s+(?=["'“‘(A-Z0-9])/).filter((s) => s.trim());

export function fmt(t: number) {
  const m = Math.floor(Math.max(t, 0) / 60);
  const s = Math.max(t, 0) - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

/** Runs of number words (or digits) in a sentence, as script_lint counts them. */
export function numberRuns(sentence: string): string[][] {
  const toks =
    sentence
      .toLowerCase()
      .replaceAll("-", " ")
      .replaceAll("–", " ")
      .match(/\d[\d,.]*\d|\d|[a-z]+|[,;:.!?]/g) ?? [];
  const runs: string[][] = [];
  let cur: string[] = [];
  const isNum = (t: string) => NUMS.has(t) || /^\d/.test(t);
  toks.forEach((t, i) => {
    const nxt = toks[i + 1] ?? "";
    const nxt2 = toks[i + 2] ?? "";
    if (isNum(t)) cur.push(t);
    else if (
      cur.length &&
      t === "and" &&
      (NUMS.has(nxt) || /^\d/.test(nxt) || (nxt === "a" && NUMS.has(nxt2)))
    )
      cur.push(t);
    else if (
      t === "a" &&
      NUMS.has(nxt) &&
      (cur.length || BIG.has(nxt) || ["hundred", "half", "quarter", "dozen"].includes(nxt))
    )
      cur.push(t);
    else if (cur.length && t === "per" && nxt === "cent") cur.push(t);
    else if (cur.length && t === "cent" && cur.at(-1) === "per") cur.push(t);
    else {
      if (cur.length) runs.push(cur);
      cur = [];
    }
  });
  if (cur.length) runs.push(cur);
  return runs.filter((r) => r.some((x) => (NUMS.has(x) && !WEAK.has(x)) || /^\d/.test(x)));
}

function isBig(run: string[]) {
  return run.some((x) => {
    if (BIG.has(x)) return true;
    if (/^\d/.test(x)) {
      const n = Number(x.replaceAll(",", ""));
      return Number.isFinite(n) && n >= 1000 && !YEAR_FULL.test(x);
    }
    return false;
  });
}

function sentenceTimes(l: Line): [number, string][] {
  const total = Math.max(lintWords(l.text).length, 1);
  let done = 0;
  return sentences(l.text).map((s) => {
    const t = l.start + (l.dur * done) / total;
    done += lintWords(s).length;
    return [t, s];
  });
}

function parse(content: ScriptContent) {
  const sections: string[] = [];
  const lines: Line[] = [];
  for (const l of content.lines) {
    const section = l.section.trim();
    if (!sections.length || sections.at(-1) !== section) sections.push(section);
    const jobs = l.job
      .toLowerCase()
      .split(/[\s,·/+]+/)
      .filter(Boolean);
    if (l.surprise && !jobs.includes("surprise")) jobs.push("surprise");
    lines.push({
      id: l.id,
      text: l.text.replace(/[*_]/g, "").trim(),
      sec: sections.length - 1,
      visual: l.visual,
      jobs,
      hasJob: jobs.length > 0,
      start: 0,
      dur: 0,
    });
  }
  return { sections, lines };
}

function applyTiming(lines: Line[], wpm: number) {
  let t = 0;
  let prev: number | null = null;
  for (const l of lines) {
    if (prev !== null) t += l.sec !== prev ? SECTION_GAP : LINE_GAP;
    l.start = t;
    l.dur = lintWords(l.text).length / (wpm / 60);
    t += l.dur;
    prev = l.sec;
  }
  let offset = 0;
  for (const l of lines) {
    l.start += offset;
    if (/title (?:sting|card)/i.test(l.visual)) offset += STING_SECONDS;
  }
}

function findNames(lines: Line[], ok: Set<string>, properNouns: Set<string> | null) {
  type Tok = { w: string; start: number; end: number; i: number };
  const found: { t: number; seq: Tok[]; lineId: string }[] = [];
  for (const l of lines) {
    for (const [t, s] of sentenceTimes(l)) {
      const toks = [...s.matchAll(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]*/g)];
      let seq: Tok[] = [];
      toks.forEach((m, i) => {
        const w = m[0].replace(/['’]s$/, "");
        const cap =
          w[0] === w[0]!.toUpperCase() &&
          w[0] !== w[0].toLowerCase() &&
          !(w.length > 1 && w === w.toUpperCase()) &&
          !I_FORMS.has(w.toLowerCase());
        const tok = { w, start: m.index, end: m.index + m[0].length, i };
        const adjacent = seq.length > 0 && s.slice(seq.at(-1)!.end, m.index) === " ";
        if (cap && (!seq.length || adjacent)) {
          seq.push(tok);
          return;
        }
        if (seq.length) found.push({ t, seq, lineId: l.id });
        seq = cap ? [tok] : [];
      });
      if (seq.length) found.push({ t, seq, lineId: l.id });
    }
  }
  const known = (w: string) => {
    const x = w.toLowerCase();
    return ok.has(x) || (x.endsWith("s") && ok.has(x.slice(0, -1)));
  };
  const names: { t: number; name: string; lineId: string }[] = [];
  for (const { t, seq, lineId } of found) {
    let toks = seq.map((x) => x.w);
    let startsSentence = seq[0]!.i === 0;
    while (toks.length && LEAD_STOP.has(toks[0]!.toLowerCase())) {
      toks = toks.slice(1);
      startsSentence = false;
    }
    if (!toks.length) continue;
    const name = toks.join(" ");
    if (known(name) || toks.every(known)) continue;
    if (startsSentence && toks.length === 1) {
      // A capital that only starts a sentence counts when the dictionary knows it as a name.
      if (properNouns?.has(name.toLowerCase())) names.push({ t, name, lineId });
      continue;
    }
    names.push({ t, name, lineId });
  }
  // One entry per person or place: "Maxwell" after "James Clerk Maxwell" is the same name.
  const seen = new Set<string>();
  return names
    .sort((a, b) => a.t - b.t || a.name.localeCompare(b.name))
    .filter((n) => {
      const key = n.name.split(" ").at(-1)!.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** The writing rules of PLAYBOOK section 12, as script_lint.py checks them. */
export function lintScriptReport(
  content: ScriptContent & { promise?: string },
  ctx: ScriptContext,
): { findings: Finding[]; stats: ScriptStats } {
  const wpm = ctx.settings.wordsPerMinute || DEFAULT_WPM;
  const rules = ctx.rules ?? SCIENCE_RULES;
  const spec = videoSpec(ctx);
  const hookEndBy = Math.min(HOOK_END_BY, spec.hookEnd);
  const hookCleanUntil = Math.min(HOOK_CLEAN_UNTIL, spec.hookEnd);
  const { sections, lines: L } = parse(content);
  applyTiming(L, wpm);
  const findings: Finding[] = [];
  const add = (
    severity: "error" | "warning",
    time: number,
    lineId: string,
    code: string,
    message: string,
    word?: string,
  ) =>
    findings.push({
      id: `${lineId || "script"}-${code}-${findings.length}`,
      lineId,
      severity,
      code,
      message,
      time,
      ...(word ? { word } : {}),
    });
  // The workspace's own length range replaces the full-length rule only.
  const own = ctx.format === "explainer" && (ctx.length ?? "full") === "full";
  const range = own
    ? ([
        60 * (ctx.settings.minMinutes ?? spec.range[0] / 60),
        60 * (ctx.settings.maxMinutes ?? spec.range[1] / 60),
      ] as const)
    : spec.range;

  const newFormat = L.some((l) => l.hasJob);
  const end = L.length ? L.at(-1)!.start + L.at(-1)!.dur : 0;

  // ---- format ----
  for (const l of L) {
    if (!l.visual.trim())
      add(
        "error",
        l.start,
        l.id,
        "NO-VISUAL",
        "no *Visual:* note: design the picture with the line",
      );
    if (newFormat && !l.hasJob)
      add(
        "error",
        l.start,
        l.id,
        "NO-JOB",
        "no *Job:* tag: what does this line do for the viewer?",
      );
    for (const j of l.jobs)
      if (!JOB_SET.has(j))
        add(
          "error",
          l.start,
          l.id,
          "BAD-JOB",
          `unknown job '${j}' (use: ${[...JOBS].sort().join(" ")})`,
        );
  }
  if (newFormat && !content.promise?.trim())
    add(
      "warning",
      0,
      "",
      "NO-PROMISE",
      "add **Promise:** to the header (what the title and thumbnail promise)",
    );

  // ---- the claim, and what keeps viewers after it ----
  const surprises = L.filter((l) => l.jobs.includes("surprise"));
  const { claim, pulse } = rules;
  const has = (l: Line, jobs: readonly string[]) => l.jobs.some((j) => jobs.includes(j));
  const first = L.find((l) => has(l, claim.jobs));
  if (first) {
    if (first.start > claim.by)
      add("error", first.start, first.id, "HOOK-LATE",
        `first ${claim.word} starts at ${fmt(first.start)} (rule: by ${fmt(claim.by)})`); // prettier-ignore
  } else if (newFormat)
    add("error", 0, "", rules === SCIENCE_RULES ? "NO-SURPRISES" : "NO-CLAIM",
      `no line is tagged ${claim.jobs.join(", ").replace(/, ([^,]*)$/, " or $1")}`); // prettier-ignore
  if (pulse) {
    const beats = L.filter((l) => has(l, pulse.jobs));
    for (let i = 0; i + 1 < beats.length; i++) {
      const a = beats[i]!;
      const b = beats[i + 1]!;
      const gap = b.start - a.start;
      if (gap > pulse.warn)
        add(gap > pulse.error ? "error" : "warning", a.start, a.id, rules === SCIENCE_RULES ? "SURPRISE-GAP" : "PULSE-GAP",
          `${gap.toFixed(0)} s until the next ${pulse.word} (line ${L.indexOf(b) + 1}) (rule: every 30-${pulse.warn} s, never over ${pulse.error})`); // prettier-ignore
    }
  }

  const stingLine = L.find((l) => /title (?:sting|card)/i.test(l.visual));
  const hookLines = L.filter((l) => l.sec === L[0]?.sec);
  const hookEndLine = stingLine ?? hookLines.at(-1);
  const hookEnd = hookEndLine ? hookEndLine.start + hookEndLine.dur : 0;
  if (hookEndLine && hookEnd > hookEndBy)
    add("warning", hookEnd, hookEndLine.id, "HOOK-LONG",
      `the cold open runs to ${fmt(hookEnd)} before the title (rule: by ${fmt(hookEndBy)})`); // prettier-ignore

  // ---- sentences ----
  const allSent: [number, Line, string][] = [];
  for (const l of L) for (const [t, s] of sentenceTimes(l)) allSent.push([t, l, s]);
  for (const [t, l, s] of allSent) {
    const low = s.toLowerCase().replaceAll("-", " ").replaceAll("–", " ");
    const n = lintWords(s).length;
    const early = t < hookCleanUntil;
    if (rules.yearOpener && YEAR_OPENER.test(low)) add(rules.yearOpener, t, l.id, "YEAR-OPENER", `sentence opens with a year: "${s.slice(0, 60)}"`);
    else if (rules.yearInHook && early && YEAR.test(low))
      add(rules.yearInHook, t, l.id, "HOOK-HISTORY", `a year in the first ${hookCleanUntil.toFixed(0)} s: "${s.slice(0, 60)}"`);
    for (const p of THROAT)
      if (s.toLowerCase().includes(p))
        add(early ? "error" : "warning", t, l.id, "THROAT-CLEAR", `"${p}": cut it, start with the idea`);
    if (rules.definitionInHook && early && DEFINITION.test(s.toLowerCase()))
      add("warning", t, l.id, "HOOK-DEFINITION", "a definition in the hook: show the strange thing first");
    if (n > SENT_ERR) add("error", t, l.id, "LONG-SENTENCE", `${n} words (rule: under ${SENT_WARN}, never over ${SENT_ERR})`);
    else if (n > SENT_WARN) add("warning", t, l.id, "LONG-SENTENCE", `${n} words (rule: under ${SENT_WARN})`);
    const runs = numberRuns(s);
    if (rules.multiNumber && runs.length > 1)
      add("warning", t, l.id, "MULTI-NUMBER", `${runs.length} numbers in one sentence (${runs.map((r) => r.join(" ")).join(", ")})`);
  } // prettier-ignore

  // big numbers need a human-scale comparison in the same or the next line
  if (rules.bareNumber) L.forEach((l, i) => {
    const big = sentences(l.text).flatMap((s) => numberRuns(s)).filter(isBig);
    if (!big.length) return;
    const near = l.text + " " + (L[i + 1]?.text ?? "");
    if (!COMPARE.test(near.toLowerCase()))
      add("warning", l.start, l.id, "BARE-NUMBER", `'${big[0]!.join(" ")}' with no comparison in this or the next line`);
  }); // prettier-ignore

  // ---- visuals ----
  for (const l of L) {
    if (!l.visual) continue;
    const labels = l.visual.match(/`[^`]+`/g) ?? [];
    if (labels.length > 1)
      add("warning", l.start, l.id, "LABELS", `${labels.length} on-screen texts: let the picture explain (max 1)`);
    const rest = l.visual.replace(/`[^`]+`|\bLabels?:/g, " ");
    if (lintWords(rest).length < 6)
      add("warning", l.start, l.id, "LABEL-ONLY", "the visual is mostly text: what does the picture *do*?");
  } // prettier-ignore

  // ---- every act ends on an open loop ----
  if (rules.openLoops)
    sections.forEach((title, si) => {
      const secLines = L.filter((l) => l.sec === si);
      if (
        !secLines.length ||
        si === L.at(-1)!.sec ||
        /ending|outro|end screen|credits/i.test(title)
      )
        return;
      const last = secLines.at(-1)!;
      const sents = sentences(last.text).map((s) => s.toLowerCase());
      if (!(
        last.text.includes("?") ||
        last.jobs.some((j) => LOOP_JOBS.has(j)) ||
        sents.some((s) => /^(?:but|so)\b/.test(s)) ||
        PROMISE.test(last.text.toLowerCase())
      ))
        add(
          "warning",
          last.start,
          last.id,
          "OPEN-LOOP",
          `act "${title}" ends without a question or a "But…"`,
        );
    });

  // ---- names ----
  const ok = new Set([...NAMES_OK, ...ctx.settings.dictionary.map((w) => w.toLowerCase())]);
  const names = findNames(
    L,
    ok,
    ctx.properNouns ? new Set(ctx.properNouns.map((w) => w.toLowerCase())) : null,
  );
  if (rules.namesInHook)
    for (const n of names)
      if (n.t < hookCleanUntil)
        add("warning", n.t, n.lineId, "HOOK-NAMES", `'${n.name}' in the first ${hookCleanUntil.toFixed(0)} s (no names in the hook)`); // prettier-ignore
  const earlyNames = names.filter((n) => n.t < NAMES_WINDOW).map((n) => n.name);
  if (rules.namesMax !== null && earlyNames.length > rules.namesMax)
    add("warning", NAMES_WINDOW, "", "NAMES-EARLY",
      `${earlyNames.length} names in the first ${(NAMES_WINDOW / 60).toFixed(0)} min (max ${rules.namesMax}): ${earlyNames.join(", ")}`); // prettier-ignore

  // ---- length: narration + demo holds + title card + end screen ----
  const holds = L.reduce(
    (sum, l) =>
      sum +
      [...l.visual.matchAll(/Hold (\d+(?:\.\d+)?) ?s/g)].reduce((h, m) => h + Number(m[1]), 0),
    0,
  );
  const outro = spec.endScreen;
  const final = end + holds + outro;
  const [min, max] = range;
  if (ctx.checkLength !== false && L.length) {
    if (final < min)
      add("error", end, "", "TOO-SHORT",
        `about ${fmt(final)} in total (narration ${fmt(end)} + holds ${holds.toFixed(0)} s + end screen); the rule is ${fmt(min)}–${fmt(max)}: add story, not padding`); // prettier-ignore
    else if (final > max)
      add(
        "error",
        end,
        "",
        "TOO-LONG",
        `about ${fmt(final)} in total; the rule is ${fmt(min)}–${fmt(max)}`,
      );
  }
  const nWords = L.reduce((n, l) => n + lintWords(l.text).length, 0);
  const avg = nWords / Math.max(allSent.length, 1);
  if (avg > AVG_SENT_WARN)
    add("warning", 0, "", "LONG-AVERAGE", `average sentence is ${avg.toFixed(1)} words (target ${AVG_SENT_WARN.toFixed(0)} or fewer)`); // prettier-ignore

  // ---- spelling (spellcheck.py, British or American) ----
  const unknown = new Set(ctx.misspelled?.map((w) => w.toLowerCase()));
  const allowed = new Set(ctx.settings.dictionary.map((w) => w.toLowerCase()));
  if (unknown.size)
    for (const l of L) {
      const seen = new Set<string>();
      for (const raw of l.text.match(/[a-zA-Z]+(?:['’][a-zA-Z]+)*/g) ?? []) {
        const w = raw.replaceAll("’", "'").toLowerCase();
        if (seen.has(w) || allowed.has(w) || !unknown.has(w)) continue;
        seen.add(w);
        add("warning", l.start, l.id, "SPELLING", `"${raw}" isn't in the ${ctx.settings.spellingVariant === "british" ? "British" : "American"} English dictionary`, w); // prettier-ignore
      }
    }

  findings.sort((a, b) =>
    a.severity === b.severity ? a.time - b.time : a.severity === "error" ? -1 : 1,
  );
  const gaps = surprises.slice(1).map((b, i) => b.start - surprises[i]!.start);
  return {
    findings,
    stats: {
      lines: L.length,
      words: nWords,
      end,
      final,
      avg,
      surprises: surprises.length,
      firstSurprise: first?.start ?? null,
      maxGap: gaps.length ? Math.max(...gaps) : null,
      hookEnd,
      names: names.map((n) => ({ name: n.name, time: n.t, lineId: n.lineId })),
      range,
    },
  };
}

export function lintScript(content: ScriptContent & { promise?: string }, ctx: ScriptContext) {
  return lintScriptReport(content, ctx).findings;
}
