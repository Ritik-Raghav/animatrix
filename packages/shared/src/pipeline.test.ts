import { describe, expect, it } from "vitest";
import { GPU_QUEUES, QUEUE_NAMES, STEP_KINDS, STEPS } from "./pipeline";

import { readStageChain } from "./ai";

describe("pipeline constants", () => {
  it("F04-T07: only unconfigured Style frames inherit the Script chain", async () => {
    const read = (stage: string) => Promise.resolve(stage === "script" ? ["writer", "backup"] : []);
    expect(await readStageChain("styleframes", read)).toEqual(["writer", "backup"]);
    expect(await readStageChain("scenes", read)).toEqual([]);
    expect(await readStageChain("styleframes", (stage) => Promise.resolve([stage]))).toEqual([
      "styleframes",
    ]);
  });
  it("defines exactly one step definition per step kind, in pipeline order", () => {
    expect(STEPS.map((s) => s.kind)).toEqual([...STEP_KINDS]);
  });

  it("gives every step a unique display number", () => {
    const numbers = STEPS.map((s) => s.number);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("locks only the script and the voice", () => {
    const locking = STEPS.filter((s) => s.checkpoint === "approve_and_lock").map((s) => s.kind);
    expect(locking).toEqual(["script", "voice"]);
  });

  it("only lists real queues as GPU queues", () => {
    for (const q of GPU_QUEUES) expect(QUEUE_NAMES).toContain(q);
  });
});
