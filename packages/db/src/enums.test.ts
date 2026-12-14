import { QUEUE_NAMES, STEP_KINDS, STEP_STATES } from "@animatrix/shared";
import { describe, expect, it } from "vitest";
import { QueueName, StepKind, StepState } from "./generated/prisma/enums";

describe("Prisma enums mirror @animatrix/shared", () => {
  it("StepKind", () => {
    expect(Object.values(StepKind)).toEqual([...STEP_KINDS]);
  });
  it("StepState", () => {
    expect(Object.values(StepState)).toEqual([...STEP_STATES]);
  });
  it("QueueName", () => {
    expect(Object.values(QueueName)).toEqual([...QUEUE_NAMES]);
  });
});
