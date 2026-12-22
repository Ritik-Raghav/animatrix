/**
 * What the script linter asks of each genre. The craft rules (short sentences, no throat-clearing,
 * a picture and a job for every line) hold everywhere and live in `script-lint.ts`; the rules here
 * depend on the kind of video. `SCIENCE_RULES` is video-studio's `script_lint.py` unchanged.
 */
export const JOBS = [
  "surprise",
  "question",
  "answer",
  "stakes",
  "smile",
  "promise",
  "payoff",
] as const;
export type JobName = (typeof JOBS)[number];
type Severity = "error" | "warning";

export interface LintRules {
  /** What must land first: the jobs that count, what the messages call it, and by when (s). */
  claim: { jobs: readonly JobName[]; word: string; by: number };
  /** What keeps viewers after that, and how far apart it may be (s). Null: no such rhythm. */
  pulse: { jobs: readonly JobName[]; word: string; warn: number; error: number } | null;
  /** Null switches a rule off for the genre. */
  yearOpener: Severity | null;
  yearInHook: Severity | null;
  definitionInHook: boolean;
  namesInHook: boolean;
  /** Names allowed in the first three minutes; null for no limit. */
  namesMax: number | null;
  multiNumber: boolean;
  bareNumber: boolean;
  /** Every act but the last ends on a question or a "But…". */
  openLoops: boolean;
}

export const SCIENCE_RULES: LintRules = {
  claim: { jobs: ["surprise"], word: "surprise", by: 5 },
  pulse: { jobs: ["surprise"], word: "surprise", warn: 45, error: 60 },
  yearOpener: "error",
  yearInHook: "error",
  definitionInHook: true,
  namesInHook: true,
  namesMax: 3,
  multiNumber: true,
  bareNumber: true,
  openLoops: true,
};

/** Factual explainers about people's work and money: names and products are the subject. */
const FACTUAL: LintRules = {
  ...SCIENCE_RULES,
  claim: { jobs: ["surprise", "stakes"], word: "claim", by: 5 },
  pulse: { jobs: ["surprise", "stakes", "smile"], word: "surprise or raised stake", warn: 45, error: 75 }, // prettier-ignore
  yearOpener: "warning",
  yearInHook: "warning",
  namesInHook: false,
  namesMax: null,
};

export const LINT_RULES = {
  science: SCIENCE_RULES,
  general: {
    ...FACTUAL,
    claim: { jobs: ["surprise", "stakes", "question"], word: "claim", by: 5 },
  },
  technology: FACTUAL,
  business: FACTUAL,
  history: {
    ...FACTUAL,
    claim: { jobs: ["surprise", "stakes", "question"], word: "claim", by: 6 },
    pulse: { jobs: ["surprise", "stakes", "question"], word: "turn or open question", warn: 60, error: 90 }, // prettier-ignore
    yearInHook: null,
    namesMax: 6,
  },
  howto: {
    ...FACTUAL,
    claim: { jobs: ["promise", "surprise", "stakes", "payoff"], word: "result or promise", by: 8 },
    pulse: null,
    yearOpener: null,
    yearInHook: null,
    definitionInHook: false,
    bareNumber: false,
    openLoops: false,
  },
  story: {
    ...FACTUAL,
    claim: { jobs: ["stakes", "question", "surprise"], word: "trouble or question", by: 10 },
    pulse: { jobs: ["surprise", "stakes", "question", "smile"], word: "change for the character", warn: 60, error: 100 }, // prettier-ignore
    yearOpener: null,
    yearInHook: null,
    multiNumber: false,
    bareNumber: false,
  },
  product: {
    ...FACTUAL,
    claim: { jobs: ["stakes", "surprise", "question", "promise"], word: "problem", by: 5 },
    pulse: null,
    bareNumber: false,
    openLoops: false,
  },
} satisfies Record<string, LintRules>;
