import { z } from "zod";

/*
 * Artefact content shapes (ARCHITECTURE.md section 5): defined once here, validated on every
 * write. Constraints providers can't express in JSON Schema stay in the prompt and are checked
 * after parsing, so the schemas sent to models stay plain.
 */

/** One topic pitch, as the playbook's step 0 defines it. */
export const pitchSchema = z.object({
  title: z.string().describe("A working title, under 70 characters"),
  hook: z.string().describe("The first line the viewer hears: a surprise, a question or a stake"),
  journey: z
    .array(z.string())
    .describe("Where the video goes, stop by stop: 3 to 6 short stops in order"),
  surprises: z.array(z.string()).describe("The 2 to 4 biggest surprises along the way"),
  reveal: z.string().describe("The final reveal that pays off the hook"),
});
export type Pitch = z.infer<typeof pitchSchema>;

export const pitchSetSchema = z.object({ pitches: z.array(pitchSchema) });
export type PitchSet = z.infer<typeof pitchSetSchema>;

/** Checks the counts the prompt asks for; returns readable problems, empty when fine. */
export function pitchProblems(set: PitchSet, expected: number): string[] {
  const problems: string[] = [];
  if (set.pitches.length !== expected) {
    problems.push(`Expected ${expected} pitches, got ${set.pitches.length}.`);
  }
  set.pitches.forEach((p, i) => {
    const n = i + 1;
    if (!p.title.trim() || !p.hook.trim() || !p.reveal.trim())
      problems.push(`Pitch ${n} is missing text.`);
    if (p.journey.length < 3 || p.journey.length > 6)
      problems.push(`Pitch ${n} needs 3 to 6 stops.`);
    if (p.surprises.length < 1 || p.surprises.length > 4)
      problems.push(`Pitch ${n} needs 1 to 4 surprises.`);
  });
  return problems;
}
