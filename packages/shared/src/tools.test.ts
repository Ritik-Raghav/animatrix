import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toolSchemaFiles } from "./tool-schemas";
import { voiceQcInputSchema } from "./tools";

describe("the Python tools contract", () => {
  it("matches the JSON Schema files the Python side reads (run tool-schemas after a change)", () => {
    for (const [name, text] of Object.entries(toolSchemaFiles())) {
      const path = new URL(`../../../services/pipeline-py/schemas/${name}`, import.meta.url);
      expect(readFileSync(path, "utf8"), name).toBe(text);
    }
  });

  it("fills defaults on input", () => {
    const job = voiceQcInputSchema.parse({ takes: [{ id: "t1", path: "/a.wav", text: "Hi." }] });
    expect(job.hardWords).toEqual([]);
  });
});
