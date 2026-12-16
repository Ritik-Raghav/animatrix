import { fileURLToPath } from "node:url";
import type { ToolProgress } from "@animatrix/shared";
import { describe, expect, it } from "vitest";
import { runTool, ToolError } from "./python";

const options = {
  python: "python3",
  dir: fileURLToPath(new URL("../../../../services/pipeline-py", import.meta.url)),
};

function alive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("the Python tools runner (ARCHITECTURE.md section 8.2)", () => {
  it("passes the job in, forwards progress and checks the result", async () => {
    const events: ToolProgress[] = [];
    const result = await runTool(
      "selftest",
      { steps: 3, echo: { line: "s14" } },
      { ...options, onProgress: (e) => events.push(e) },
    );
    expect(result).toEqual({ echo: { line: "s14" } });
    expect(events.map((e) => e.pct)).toEqual([33, 66, 100]);
    expect(events[0]).toEqual({ type: "progress", pct: 33, stage: "counting", msg: "step 1" });
  });

  it("checks the job before starting Python", async () => {
    await expect(runTool("selftest", { steps: -1 }, options)).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("reports an invalid job (exit 2) and a crash (exit 1) with the reason, not the trace", async () => {
    const invalid = await runTool("selftest", { steps: 1, fail: "validation" }, options).catch(
      (e: unknown) => e,
    );
    expect(invalid).toBeInstanceOf(ToolError);
    expect(invalid).toMatchObject({
      code: "invalid",
      message: "selftest rejected its job: The selftest was asked to reject its input.",
    });
    const crash = await runTool("selftest", { steps: 1, fail: "crash" }, options).catch(
      (e: unknown) => e,
    );
    expect(crash).toMatchObject({
      code: "failed",
      message: "selftest failed: RuntimeError: The selftest was asked to crash.",
    });
    expect((crash as ToolError).stderr).toMatch(/Traceback/);
  });

  it("F23-T02: stops the whole process group on timeout", async () => {
    let pid = 0;
    const err = await runTool(
      "selftest",
      { steps: 100, sleepMs: 100 },
      { ...options, timeoutMs: 400, onSpawn: (p) => (pid = p) },
    ).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "timeout" });
    await expect.poll(() => alive(pid), { timeout: 5_000 }).toBe(false);
  });

  it("F23-T02: stops on cancel after the first progress event", async () => {
    const controller = new AbortController();
    let pid = 0;
    const err = await runTool(
      "selftest",
      { steps: 100, sleepMs: 100 },
      {
        ...options,
        signal: controller.signal,
        onSpawn: (p) => (pid = p),
        onProgress: () => controller.abort(),
      },
    ).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "cancelled" });
    await expect.poll(() => alive(pid), { timeout: 5_000 }).toBe(false);
  });

  it("says how to fix a missing interpreter", async () => {
    await expect(
      runTool("selftest", { steps: 1 }, { ...options, python: "/nope/python" }),
    ).rejects.toMatchObject({ code: "missing", message: expect.stringMatching(/PIPELINE_PYTHON/) });
  });
});
