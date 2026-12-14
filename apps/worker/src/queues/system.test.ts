import type { Job } from "bullmq";
import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { createSystemProcessor } from "./system";

const fakeJob = (data: unknown) =>
  ({ data, updateProgress: vi.fn(() => Promise.resolve()) }) as unknown as Job<unknown>;

describe("system processor", () => {
  it("answers a ping", async () => {
    const result = await createSystemProcessor("w1")(fakeJob({ kind: "ping", message: "hi" }));
    expect(result).toMatchObject({ pong: true, echo: "hi", workerId: "w1" });
  });

  it("rejects an unknown job kind without retrying forever", async () => {
    await expect(createSystemProcessor("w1")(fakeJob({ kind: "format-disk" }))).rejects.toThrow(
      ZodError,
    );
  });
});
