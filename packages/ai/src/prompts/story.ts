import { packOf, specOf, withDirection, type PromptDirection } from "./direction";
import { writingRules } from "./script";

export const HOOKS_PROMPT_VERSION = "hooks@3";
export const BEATS_PROMPT_VERSION = "beats@3";

/** Step 2a: five genuinely different cold opens, each in the script format. */
export function hooksPrompt(d: PromptDirection) {
  const { basis, hooks } = packOf(d);
  const { lines, span, at } = specOf(d).hook;
  return withDirection(
    `${basis}${writingRules(d)}
Write five genuinely different cold opens, not five wordings of one: one of each type (${hooks.types}). Each is the first ${span} seconds of the video in ${lines} lines: 0 to ${at[0]} s ${hooks.open}; ${at[0]} to ${at[1]} s ${hooks.turn}; ${at[1]} to ${at[2]} s ${hooks.promise}, with a 1 to 2 second flash-forward of the climax visual, and the title card in the visual of the last line ("then the title card"). Give each line its visual and its jobs (${hooks.first}), and each hook its promise, why it works and its main risk.`,
    d,
  );
}

/** Added to the hook prompt when the checker found errors in some of them. */
export const HOOKS_REVISION =
  "\nThe checker reported errors in the cold opens below. Fix every error and keep each one's type. Return them in the same order.";

/** Step 2b: the whole video as beats, the chosen hook's lines first. */
export function beatsPrompt(
  d: PromptDirection,
  { cold, target }: { cold: number; target: number },
) {
  const { basis, beats } = packOf(d);
  return withDirection(
    `${basis}Design the whole video as beats before any narration is written (step 2b). The script is written to these pictures later, and its narration never just describes them.
First the visual language: one rule for each recurring element (colours, recurring models, the progress device, demo cards).
The cold open is the chosen hook, already written: for each of its ${cold} lines, in order, give the question it raises, what changes on screen, what the viewer understands, any on-screen text and whether it is a thumbnail shot.
Then every beat after it, in act order, one main idea each (about one beat every 10 to 15 seconds), covering about ${target - specOf(d).hookSeconds} seconds: its act, the question it raises in the viewer, ${beats.picture}, what changes on screen, what the viewer understands when it does, its jobs and rough whole seconds. Show, then tell. ${beats.rhythm} ${beats.ends} At most one short on-screen text per beat; numbers on screen only when the number is the point. At least one shot a minute beautiful enough to be a thumbnail.`,
    d,
  );
}
