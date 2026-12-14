import { describe, expect, it } from "vitest";
import { runCheck } from "./checks";

describe("runCheck", () => {
  it("reports up with a latency", async () => {
    const check = await runCheck("db", () => Promise.resolve());
    expect(check).toMatchObject({ name: "db", status: "up" });
    expect(check.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("reports down with the error message", async () => {
    const check = await runCheck("db", () => Promise.reject(new Error("refused")));
    expect(check).toMatchObject({ status: "down", error: "refused" });
  });

  it("times out", async () => {
    const check = await runCheck("db", () => new Promise(() => undefined), 20);
    expect(check.status).toBe("down");
    expect(check.error).toBe("timed out after 20 ms");
  });
});
