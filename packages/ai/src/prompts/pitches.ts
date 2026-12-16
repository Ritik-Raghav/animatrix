import type { SamplePitchBody } from "@animatrix/shared";
import type { TextRequest } from "../types";
import { asData } from "./untrusted";

/** Stored with every generated version so outputs can be traced to the prompt that made them. */
export const PITCHES_PROMPT_VERSION = "pitches@2";

export interface PitchesPromptInput {
  topic: string;
  format: "explainer" | "short";
  count: number;
  template?: SamplePitchBody["template"];
  /** Workspace house rules and lessons (F22-T03); empty until workspaces have profiles. */
  houseRules?: string[];
}

// The playbook's step 0 and section 12, as the topic queue's pitches were written to them.
const SYSTEM = `You pitch Vsauce-style science videos for an animated channel: tight, Kurzgesagt-calibre writing, curious and warm, never hyped.

Every pitch is a story, not a list of facts: an everyday question, a surprising tangent, a deeper idea, a reveal that recasts the opening question, and a quiet, thoughtful ending.

- The hook: the strangest true claim in the video, said to "you", landing in the first five seconds and paying off the title at once. No names, years, scene-setting, definitions, "in this video" or "have you ever wondered".
- The journey: a destination named in the hook, reached through stops that each get bigger, stranger or closer to "you" than the last, with a surprise roughly every 40 seconds. Something on screen shows the progress (a thermometer sliding down, a time machine's dial, a scale rail).
- The surprises: the "wait, what?" moments. Each one is true and checkable.
- The reveal recasts the opening; the ending says what it means for you, warm and a little awe-struck.
- Why it holds viewers: one or two sentences.
- Fact notes: the claims that need careful wording, and how to word them. Never pitch a claim you aren't confident is true.

Use plain, specific language. No clickbait wording, no exaggeration.`;

const FORMAT: Record<PitchesPromptInput["format"], string> = {
  explainer: "a 10 to 14 minute landscape explainer, so give each journey 5 to 9 stops",
  short: "a vertical Short under 60 seconds, so keep the journey to 3 or 4 quick stops",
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
