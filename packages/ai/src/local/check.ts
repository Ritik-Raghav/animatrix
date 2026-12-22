import { z } from "zod";
import { isAiError } from "../errors";
import type { LlmAdapter } from "../types";

/*
 * The capability check (F04, F04-T09): run once per local model after it's downloaded, or on
 * request. It asks for structured output three times, checks the model can find a detail at
 * the start of a long prompt, and measures how fast it writes.
 */

export interface CapabilityResult {
  jsonPasses: number;
  jsonTries: number;
  contextOk: boolean;
  /** Output tokens per second while writing the short answers. */
  tokensPerSec: number | null;
  latencyMs: number;
  verdict: "ok" | "weak";
}

const outline = z.object({
  title: z.string().min(1),
  stops: z.array(z.string().min(1)).min(3).max(5),
});

const TOPICS = ["Why is the sea salty?", "How do bees see colour?", "Why do stars twinkle?"];

/** Long enough (about 7,000 tokens) to need the 8k context Animatrix asks for. */
export function longPrompt(code: string): string {
  const objects = ["tide", "glacier", "comet", "forest", "volcano", "river", "desert", "nebula"];
  const verbs = ["shifted", "glowed", "cooled", "drifted", "settled", "rose", "turned", "slowed"];
  const lines = Array.from({ length: 440 }, (_, i) => {
    const thing = objects[i % objects.length]!;
    const verb = verbs[(i * 3) % verbs.length]!;
    return `Note ${i + 1}: the ${thing} ${verb} a little over hour ${(i % 24) + 1}, as it often does.`;
  });
  return `The reference code for this document is ${code}. Remember it.\n\n${lines.join("\n")}\n\nWhat was the reference code given at the very start of this document?`;
}

export async function checkModel(
  adapter: LlmAdapter,
  model: string,
  options: { signal?: AbortSignal; onStep?: (step: string) => void } = {},
): Promise<CapabilityResult> {
  const started = performance.now();
  let passes = 0;
  let outputTokens = 0;
  let writingMs = 0;

  for (const [i, topic] of TOPICS.entries()) {
    options.onStep?.(`Structured answer ${i + 1} of ${TOPICS.length}`);
    const t0 = performance.now();
    try {
      const result = await adapter.generateStructured(
        {
          model,
          system: "You outline explainer videos. Keep every stop under twelve words.",
          messages: [
            {
              role: "user",
              content: `Outline a short video: ${topic} Give a title and 3 to 5 stops.`,
            },
          ],
          maxOutputTokens: 1_500,
        },
        outline,
        options.signal,
      );
      // A repaired answer means the model missed the format the first time.
      if (!result.repaired) passes += 1;
      outputTokens += result.usage.outputTokens;
      writingMs += performance.now() - t0;
    } catch (err) {
      if (options.signal?.aborted || (isAiError(err) && err.code !== "schema")) throw err;
    }
  }

  options.onStep?.("Long-context check");
  const code = `ORBIT-${Math.floor(1000 + Math.random() * 9000)}`;
  let contextOk = false;
  try {
    const answer = await adapter.generateStructured(
      { model, messages: [{ role: "user", content: longPrompt(code) }], maxOutputTokens: 800 },
      z.object({ code: z.string() }),
      options.signal,
    );
    contextOk = answer.data.code.trim().toUpperCase() === code;
  } catch (err) {
    if (
      options.signal?.aborted ||
      (isAiError(err) && err.code !== "schema" && err.code !== "context_too_long")
    ) {
      throw err;
    }
  }

  const tokensPerSec =
    writingMs > 0 && outputTokens > 0
      ? Math.round((outputTokens / writingMs) * 1000 * 10) / 10
      : null;
  return {
    jsonPasses: passes,
    jsonTries: TOPICS.length,
    contextOk,
    tokensPerSec,
    latencyMs: Math.round(performance.now() - started),
    // Invalid JSON two times out of three, or a lost context, means weaker results (F04-T09).
    verdict: passes >= 2 && contextOk ? "ok" : "weak",
  };
}
