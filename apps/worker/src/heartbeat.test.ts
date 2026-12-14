import { workerHeartbeatSchema } from "@animatrix/shared";
import { describe, expect, it } from "vitest";
import { buildHeartbeat, heartbeatKey } from "./heartbeat";

describe("heartbeat", () => {
  it("builds a heartbeat the API can parse", () => {
    const hb = buildHeartbeat(
      {
        id: "w1",
        pid: 42,
        hostname: "laptop",
        version: "0.1.0",
        queues: ["system"],
        startedAt: new Date("2026-12-15T00:00:00Z"),
      },
      new Date("2026-12-15T00:00:05Z"),
    );
    expect(workerHeartbeatSchema.parse(hb)).toEqual(hb);
    expect(hb.lastSeenAt).toBe("2026-12-15T00:00:05.000Z");
  });

  it("uses the shared key prefix", () => {
    expect(heartbeatKey("w1")).toBe("animatrix:worker:heartbeat:w1");
  });
});
