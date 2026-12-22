import { z } from "zod";
import { LINT_RULES, type LintRules } from "./lint-rules";

/*
 * What kind of video this is: its genre (how it's told and checked), its tone (the mood laid over
 * any genre) and its length. Labels and rules live here for the app and the worker; the words the
 * models read are in `@animatrix/ai` (prompts/genres.ts). A brief saved before genres existed
 * reads as a curious science explainer, which is what the app made then.
 */

export const GENRE_IDS = [
  "general",
  "science",
  "technology",
  "history",
  "business",
  "howto",
  "story",
  "product",
] as const;
export type Genre = (typeof GENRE_IDS)[number];

/**
 * `sourced`: every fact needs a source and a quote (science, history, money).
 * `flexible`: sources and notes are used when given, and the outline can be written without them.
 */
export type ResearchMode = "sourced" | "flexible";

export interface GenreInfo {
  label: string;
  description: string;
  research: ResearchMode;
  lint: LintRules;
  /** The five different kinds of cold open the hook lab writes. */
  hooks: readonly { type: string; label: string }[];
  /** A topic to show in the empty composer. */
  example: string;
}

const EVERYDAY_HOOKS = [
  { type: "paradox", label: "The paradox" },
  { type: "you scenario", label: "The “you” scenario" },
  { type: "impossible number", label: "The impossible number" },
  { type: "visual demonstration", label: "The visual demonstration" },
  { type: "wrong obvious answer", label: "The question with a wrong obvious answer" },
] as const;

export const GENRES: Record<Genre, GenreInfo> = {
  general: {
    label: "Any topic",
    description: "An explainer shaped by its subject",
    research: "sourced",
    lint: LINT_RULES.general,
    hooks: EVERYDAY_HOOKS,
    example: "Why do we shake hands?",
  },
  science: {
    label: "Science",
    description: "Strange true claims, sourced facts, a sense of awe",
    research: "sourced",
    lint: LINT_RULES.science,
    hooks: EVERYDAY_HOOKS,
    example: "Why does the Sun keep shining?",
  },
  technology: {
    label: "Technology",
    description: "How a product, system or bill really works",
    research: "sourced",
    lint: LINT_RULES.technology,
    hooks: [
      { type: "the bill", label: "The bill nobody can explain" },
      { type: "the failure", label: "The day it broke" },
      { type: "hidden machine", label: "What happens when you press the button" },
      { type: "you scenario", label: "The “you” scenario" },
      { type: "wrong obvious answer", label: "The question with a wrong obvious answer" },
    ],
    example: "What happens when you send a message?",
  },
  history: {
    label: "History",
    description: "Turning points, told as cause and effect",
    research: "sourced",
    lint: LINT_RULES.history,
    hooks: [
      { type: "turning point", label: "The turning point" },
      { type: "you are there", label: "You are there" },
      { type: "ordinary object", label: "The ordinary object with a past" },
      { type: "wrong story", label: "The story everyone was taught wrong" },
      { type: "small cause", label: "The small cause of something huge" },
    ],
    example: "Why did Sweden keep banning coffee?",
  },
  business: {
    label: "Business",
    description: "Money, markets and decisions, made concrete",
    research: "sourced",
    lint: LINT_RULES.business,
    hooks: [
      { type: "impossible number", label: "The number that makes no sense" },
      { type: "the bad deal", label: "The deal that looks like a mistake" },
      { type: "the quiet change", label: "The change nobody noticed" },
      { type: "you scenario", label: "The “you” scenario" },
      { type: "wrong obvious answer", label: "The question with a wrong obvious answer" },
    ],
    example: "Why is popcorn so expensive at the cinema?",
  },
  howto: {
    label: "How-to",
    description: "One result, in clear steps",
    research: "flexible",
    lint: LINT_RULES.howto,
    hooks: [
      { type: "finished result", label: "The finished result" },
      { type: "common mistake", label: "The mistake most people make" },
      { type: "before and after", label: "Before and after" },
      { type: "the shortcut", label: "The step you can skip" },
      { type: "wrong obvious answer", label: "The obvious way that doesn’t work" },
    ],
    example: "How to sharpen a kitchen knife",
  },
  story: {
    label: "Story",
    description: "A character, a problem and a turn",
    research: "flexible",
    lint: LINT_RULES.story,
    hooks: [
      { type: "in trouble", label: "Already in trouble" },
      { type: "strange rule", label: "A world with one strange rule" },
      { type: "object with a secret", label: "The object with a secret" },
      { type: "a choice", label: "The choice" },
      { type: "the end first", label: "The last moment first" },
    ],
    example: "A lighthouse keeper who is afraid of the dark",
  },
  product: {
    label: "Product",
    description: "What it does and for whom, shown in use",
    research: "flexible",
    lint: LINT_RULES.product,
    hooks: [
      { type: "problem moment", label: "The moment it goes wrong" },
      { type: "before and after", label: "Before and after" },
      { type: "the workaround", label: "The workaround everyone puts up with" },
      { type: "you scenario", label: "The “you” scenario" },
      { type: "wrong obvious answer", label: "The fix that doesn’t fix it" },
    ],
    example: "An app that splits the bill for you",
  },
};

export const TONE_IDS = ["curious", "documentary", "calm", "funny", "epic", "horror"] as const;
export type Tone = (typeof TONE_IDS)[number];

export const TONES: Record<Tone, { label: string; description: string }> = {
  curious: { label: "Curious", description: "Warm and wide-eyed, with a light touch" },
  documentary: { label: "Documentary", description: "Measured and exact, lets facts speak" },
  calm: { label: "Calm", description: "Gentle and unhurried, one thought at a time" },
  funny: { label: "Funny", description: "Deadpan, and never at the viewer’s expense" },
  epic: { label: "Epic", description: "Big scale, rising stakes, a real payoff" },
  horror: { label: "Horror", description: "Dread from true details, a slow reveal" },
};

/** Landscape lengths. A Short is always vertical and under a minute. */
export const LENGTH_IDS = ["full", "mid", "brief"] as const;
export type VideoLength = (typeof LENGTH_IDS)[number];

/** The parts of a brief that say what kind of video it is. */
export const directionFields = {
  // Defaults for briefs saved before these existed; new videos always say.
  genre: z.enum(GENRE_IDS).default("science"),
  tone: z.enum(TONE_IDS).default("curious"),
  length: z.enum(LENGTH_IDS).default("full"),
};
export const directionSchema = z.object(directionFields);
export type Direction = z.infer<typeof directionSchema>;

export interface VideoSpec {
  label: string;
  /** Seconds: the finished video, end screen included. */
  range: readonly [number, number];
  /** What the menus call the length. */
  lengthLabel: string;
  /** Seconds after the last line: the end screen, or a short tail for a Short. */
  tail: number;
  endScreen: number;
  /** The cold open ends by this time (s). */
  hookEnd: number;
  /** About how long the cold open runs, for planning the beats after it (s). */
  hookSeconds: number;
  /** The hook lab's shape: how many lines, how long, and its three moments (s). */
  hook: { lines: string; span: string; at: readonly [number, number, number] };
  /** Stops in a pitch's journey. */
  stops: readonly [number, number];
  /** How the pitch prompt describes it. */
  pitch: string;
  /** One review batch, or up to three. */
  split: boolean;
}

const FULL_HOOK = { lines: "3 to 6", span: "20 to 30", at: [5, 15, 30] } as const;
const SPECS: Record<"short" | VideoLength, VideoSpec> = {
  short: {
    label: "Short",
    lengthLabel: "under 60 s",
    range: [30, 60],
    tail: 1,
    endScreen: 0,
    hookEnd: 30,
    hookSeconds: 25,
    hook: FULL_HOOK,
    stops: [3, 4],
    pitch: "a vertical Short under 60 seconds, so keep the journey to 3 or 4 quick stops",
    split: false,
  },
  full: {
    label: "Explainer",
    lengthLabel: "10–14 min",
    range: [600, 840],
    tail: 20,
    endScreen: 20,
    hookEnd: 30,
    hookSeconds: 25,
    hook: FULL_HOOK,
    stops: [5, 9],
    pitch: "a 10 to 14 minute landscape explainer, so give each journey 5 to 9 stops",
    split: true,
  },
  mid: {
    label: "Mid-length",
    lengthLabel: "4–7 min",
    range: [240, 420],
    tail: 12,
    endScreen: 12,
    hookEnd: 25,
    hookSeconds: 20,
    hook: { lines: "3 to 5", span: "15 to 25", at: [5, 12, 25] },
    stops: [4, 6],
    pitch: "a 4 to 7 minute landscape video, so give each journey 4 to 6 stops",
    split: true,
  },
  brief: {
    label: "Brief",
    lengthLabel: "1–2 min",
    range: [60, 120],
    tail: 5,
    endScreen: 5,
    hookEnd: 15,
    hookSeconds: 12,
    hook: { lines: "2 to 4", span: "10 to 15", at: [4, 9, 15] },
    stops: [3, 4],
    pitch: "a 1 to 2 minute landscape video, so keep each journey to 3 or 4 stops",
    split: false,
  },
};

export type VideoFormat = "explainer" | "short";
/** A brief's format and length, or just the format (a full-length explainer or a Short). */
export type VideoShape = VideoFormat | { format: VideoFormat; length?: VideoLength | undefined };

export function videoSpec(shape: VideoShape): VideoSpec {
  const { format, length } = typeof shape === "string" ? { format: shape, length: "full" as const } : shape; // prettier-ignore
  return SPECS[format === "short" ? "short" : (length ?? "full")];
}
