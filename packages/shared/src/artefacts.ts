import { videoSpec, type VideoShape } from "./direction";
import { z } from "zod";

/*
 * Artefact content shapes (ARCHITECTURE.md section 5): defined once here, validated on every
 * write. Constraints providers can't express in JSON Schema stay in the prompt and are checked
 * after parsing, so the schemas sent to models stay plain.
 */

/*
 * One topic pitch, as the playbook's step 0 and the topic queue write them (PLAYBOOK section 12):
 * the first hook line, a journey with a destination and an on-screen progress device, the
 * biggest surprises, the reveal, the ending, why it holds viewers and the fact notes.
 */
const pitchCore = {
  title: z.string().describe("A working title, under 70 characters"),
  hook: z
    .string()
    .describe(
      'The first line the viewer hears: the strangest true claim in the video, said to "you", paying off the title',
    ),
  journey: z
    .array(z.string())
    .describe("The stops on the way to the destination, in order, each bigger or stranger"),
  surprises: z.array(z.string()).describe("The 2 to 4 biggest surprises along the way"),
  reveal: z.string().describe("The final reveal that recasts the opening question"),
};
const pitchExtras = {
  progress: z
    .string()
    .describe("The on-screen device that shows how far along the journey the viewer is"),
  ending: z.string().describe("The last thought: what it means for you, warm and a little awed"),
  why: z.string().describe("Why it holds viewers"),
  factNotes: z
    .string()
    .describe("Risks and fact notes: claims that need careful wording, and how to word them"),
};
/** What the model writes. */
export const pitchDraftSchema = z.object({ ...pitchCore, ...pitchExtras });
/** What is stored: pitches written before the extras existed still read. */
export const pitchSchema = z.object({
  ...pitchCore,
  progress: pitchExtras.progress.optional(),
  ending: pitchExtras.ending.optional(),
  why: pitchExtras.why.optional(),
  factNotes: pitchExtras.factNotes.optional(),
});
export type Pitch = z.infer<typeof pitchSchema>;

export const pitchSetSchema = z.object({ pitches: z.array(pitchDraftSchema) });
export type PitchSet = z.infer<typeof pitchSetSchema>;

/** Checks the counts the prompt asks for; returns readable problems, empty when fine. */
export function pitchProblems(
  set: PitchSet,
  expected: number,
  shape: VideoShape = "explainer",
): string[] {
  const [least, most] = videoSpec(shape).stops;
  const problems: string[] = [];
  if (set.pitches.length !== expected) {
    problems.push(`Expected ${expected} pitches, got ${set.pitches.length}.`);
  }
  set.pitches.forEach((p, i) => {
    const n = i + 1;
    if (!p.title.trim() || !p.hook.trim() || !p.reveal.trim())
      problems.push(`Pitch ${n} is missing text.`);
    if (p.journey.length < least || p.journey.length > most)
      problems.push(
        `Pitch ${n} has ${p.journey.length} ${p.journey.length === 1 ? "stop" : "stops"}; ${least} to ${most} fit the length.`,
      );
    if (p.surprises.length < 1 || p.surprises.length > 4)
      problems.push(`Pitch ${n} needs 1 to 4 surprises.`);
  });
  return problems;
}
