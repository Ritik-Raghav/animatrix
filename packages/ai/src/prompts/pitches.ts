import type { TextRequest } from "../types";
import { packOf, SCIENCE, specOf, withDirection, type PromptDirection } from "./direction";
import { asData } from "./untrusted";

/** Stored with every generated version so outputs can be traced to the prompt that made them. */
export const PITCHES_PROMPT_VERSION = "pitches@3";

export interface PitchesPromptInput extends Partial<PromptDirection> {
  topic: string;
  format: PromptDirection["format"];
  count: number;
}

/** The pitches step (step 0): the creator's topic in, `count` pitches out. */
export function pitchesPrompt(input: PitchesPromptInput): Pick<TextRequest, "system" | "messages"> {
  const d: PromptDirection = { ...SCIENCE, ...input };
  const { pitch } = packOf(d);
  const system = `${pitch.opening}

${pitch.shape}

- The hook: ${pitch.hook}
- The journey: ${pitch.journey}
- The surprises: ${pitch.surprises}
- ${pitch.reveal}
- Why it holds viewers: one or two sentences.
- Fact notes: ${pitch.notes}

${pitch.close}`;
  return {
    system: withDirection(system, d),
    messages: [
      {
        role: "user",
        content: `Write ${input.count === 1 ? "one pitch" : `${input.count} distinct pitches`} for ${specOf(d).pitch}, based on the creator's topic below.\n\n${asData("topic", input.topic)}`,
      },
    ],
  };
}
