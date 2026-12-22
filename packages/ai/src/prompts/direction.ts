import {
  videoSpec,
  type Genre,
  type Tone,
  type VideoFormat,
  type VideoLength,
} from "@animatrix/shared";
import { GENRE_PACKS } from "./genres";
import { TONE_PACKS } from "./tones";

/** What every prompt needs to know about the video and the channel it's for. */
export interface PromptDirection {
  genre: Genre;
  tone: Tone;
  format: VideoFormat;
  length: VideoLength;
  /** Who the channel's videos are for (the channel profile). */
  audience?: string | undefined;
  /** The channel's own rules, and lessons from earlier videos that apply to this step. */
  houseRules?: string[] | undefined;
}

/** The studio's original direction: a curious, full-length science explainer. */
export const SCIENCE: PromptDirection = {
  genre: "science",
  tone: "curious",
  format: "explainer",
  length: "full",
};

export const packOf = (d: Pick<PromptDirection, "genre">) => GENRE_PACKS[d.genre];
export const specOf = (d: Pick<PromptDirection, "format" | "length">) => videoSpec(d);
export const minutes = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

type Medium = "writing" | "picture" | "sound";

/** The tone, the audience and the house rules, as paragraphs added to a step's prompt. */
export function directionNotes(d: PromptDirection, medium: Medium): string {
  return [
    TONE_PACKS[d.tone]?.[medium],
    d.audience?.trim() && `The audience: ${d.audience.trim()}`,
    d.houseRules?.length &&
      `House rules for this channel:\n${d.houseRules.map((r) => `- ${r}`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** A step's prompt with the direction's notes after it, when there are any. */
export function withDirection(prompt: string, d: PromptDirection, medium: Medium = "writing") {
  const notes = directionNotes(d, medium);
  return notes ? `${prompt}\n\n${notes}` : prompt;
}
