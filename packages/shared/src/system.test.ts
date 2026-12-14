import { describe, expect, it } from "vitest";
import { overallStatus, workerHeartbeatSchema } from "./system";

describe("overallStatus", () => {
  it("is up when every component is up", () => {
    expect(overallStatus(["up", "up"])).toBe("up");
  });
  it("is degraded when any component is degraded and none is down", () => {
    expect(overallStatus(["up", "degraded"])).toBe("degraded");
  });
  it("is down when any component is down", () => {
    expect(overallStatus(["degraded", "down", "up"])).toBe("down");
  });
  it("is up for an empty list", () => {
    expect(overallStatus([])).toBe("up");
  });
});

describe("workerHeartbeatSchema", () => {
  it("rejects unknown queue names", () => {
    const result = workerHeartbeatSchema.safeParse({
      id: "w1",
      pid: 1,
      hostname: "h",
      version: "0.0.0",
      queues: ["nope"],
      startedAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    });
    expect(result.success).toBe(false);
  });
});
