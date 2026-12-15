import type { SamplePitchBody } from "@animatrix/shared";
import type { TextRequest } from "../types";
import { asData } from "./untrusted";

/** Stored with every generated version so outputs can be traced to the prompt that made them. */
export const PITCHES_PROMPT_VERSION = "pitches@1";

export interface PitchesPromptInput {
  topic: string;
  format: "explainer" | "short";
  count: number;
  template?: SamplePitchBody["template"];
  /** Workspace house rules and lessons (F22-T03); empty until workspaces have profiles. */
  houseRules?: string[];
}

const SYSTEM = `You pitch science videos for an animated explainer channel in the style of Kurzgesagt: curious, precise and warm, never hyped.

A strong pitch:
- opens with a hook line that lands in the first five seconds: a surprise, a question or a stake, said the way a narrator would say it;
- has a journey of 3 to 6 stops that each raise a new question, so a viewer always wants the next one;
- names 2 to 4 genuine surprises, each one true and checkable;
- ends with a reveal that pays off the hook and reframes everything before it.

Use plain, specific language. No clickbait, no exaggeration, no claims you aren't confident are true.`;

const FORMAT: Record<PitchesPromptInput["format"], string> = {
  explainer: "a 10 to 14 minute landscape explainer",
  short: "a vertical Short under 60 seconds, so keep the journey to 3 quick stops",
};

const SCENE: Record<NonNullable<SamplePitchBody["template"]>, string> = {
  zoom: "a continuous zoom between scales",
  counter: "a numerical counter",
  globe: "a dive from a globe into a location",
  walk: "a character walking through the scene",
  compare: "a side-by-side comparison",
  diagram: "a diagram built one piece at a time",
};

/** The pitches step (step 0): the creator's topic in, `count` pitches out. */
export function pitchesPrompt(input: PitchesPromptInput): Pick<TextRequest, "system" | "messages"> {
  const rules = input.houseRules?.length
    ? `\n\nHouse rules for this channel:\n${input.houseRules.map((r) => `- ${r}`).join("\n")}`
    : "";
  return {
    system:
      SYSTEM +
      rules +
      (input.template ? `\nPlan one stop in each journey around ${SCENE[input.template]}.` : ""),
    messages: [
      {
        role: "user",
        content: `Write ${input.count === 1 ? "one pitch" : `${input.count} distinct pitches`} for ${FORMAT[input.format]}, based on the creator's topic below.\n\n${asData("topic", input.topic)}`,
      },
    ],
  };
}
