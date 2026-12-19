import { describe, expect, it } from "vitest";
import { batchPhase } from "./narration";

describe("what the voice batch is doing, in words", () => {
  it("names each stage, with a count where it means something", () => {
    expect(batchPhase("generating", "4", 9)).toBe("Generating takes, 4 of 9");
    expect(batchPhase("transcribing", "9", 9)).toBe("Transcribing each take to check the words, 9 of 9"); // prettier-ignore
    expect(batchPhase("checking", "3", 9)).toBe("Checking pace, drawl and effort, 3 of 9");
    expect(batchPhase("retrying", "12", 9)).toBe("Redoing the takes that failed the checks");
    expect(batchPhase("indexing", undefined, 9)).toBe("Mastering and aligning every word");
  });

  it("never counts past the total, and falls back for a stage it doesn't know", () => {
    expect(batchPhase("generating", "14", 9)).toBe("Generating takes, 9 of 9");
    expect(batchPhase("generating", "0", 9)).toBe("Generating takes");
    expect(batchPhase("warming", "1", 9)).toBe("Generating and checking takes");
  });
});
