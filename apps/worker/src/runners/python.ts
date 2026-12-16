import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  TOOL_SCHEMAS,
  toolProgressSchema,
  type ToolInput,
  type ToolName,
  type ToolOutput,
  type ToolProgress,
} from "@animatrix/shared";

export interface PythonToolOptions {
  /** The interpreter with the tools' dependencies (PIPELINE_PYTHON). */
  python: string;
  /** services/pipeline-py (PIPELINE_DIR). */
  dir: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  onProgress?: (event: ToolProgress) => void;
  /** Called with the child's process id; tests use it to check the group was stopped. */
  onSpawn?: (pid: number) => void;
}

export type ToolErrorCode = "invalid" | "failed" | "timeout" | "cancelled" | "missing";

export class ToolError extends Error {
  override name = "ToolError";
  constructor(
    readonly code: ToolErrorCode,
    message: string,
    readonly stderr = "",
  ) {
    super(message);
  }
}

const GRACE_MS = 3_000;
const STDERR_KEEP = 8_000;

/** The last meaningful line of a tool's stderr: the reason, without the traceback. */
function reason(stderr: string): string {
  const lines = stderr
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.at(-1) ?? "The tool stopped without saying why.";
}

/**
 * Runs one Python tool under the contract in ARCHITECTURE.md section 8.2: the job goes in as a
 * JSON file, progress comes back as JSON lines on stdout, the result is read from the output file
 * and checked against the same schema the Python side is tested with. On timeout or cancel, the
 * whole process group is stopped, so child processes don't outlive the job (F23-T02).
 */
export async function runTool<T extends ToolName>(
  tool: T,
  input: ToolInput<T>,
  options: PythonToolOptions,
): Promise<ToolOutput<T>> {
  const schemas = TOOL_SCHEMAS[tool];
  const job = schemas.input.safeParse(input);
  if (!job.success)
    throw new ToolError(
      "invalid",
      `The ${tool} job is invalid: ${job.error.issues[0]?.message ?? ""}`,
    );
  if (options.signal?.aborted) throw new ToolError("cancelled", `${tool} was cancelled.`);

  const dir = await mkdtemp(join(tmpdir(), `animatrix-${tool}-`));
  const inputPath = join(dir, "job.json");
  const outputPath = join(dir, "result.json");
  await writeFile(inputPath, JSON.stringify(job.data));
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        options.python,
        ["-m", "animatrix_tools", tool, "--input", inputPath, "--output", outputPath],
        {
          cwd: options.dir,
          detached: true,
          stdio: ["ignore", "pipe", "pipe"],
          env: { ...process.env, PYTHONUNBUFFERED: "1" },
        },
      );
      let stderr = "";
      let buffered = "";
      let ended: ToolError | null = null;
      if (child.pid) options.onSpawn?.(child.pid);

      const stop = (error: ToolError) => {
        if (ended || child.exitCode !== null) return;
        ended = error;
        const group = -child.pid!;
        try {
          process.kill(group, "SIGTERM");
        } catch {
          /* already gone */
        }
        setTimeout(() => {
          try {
            process.kill(group, "SIGKILL");
          } catch {
            /* already gone */
          }
        }, GRACE_MS).unref();
      };
      const timer = options.timeoutMs
        ? setTimeout(
            () =>
              stop(
                new ToolError(
                  "timeout",
                  `${tool} took longer than ${Math.round(options.timeoutMs! / 1000)} s and was stopped.`,
                ),
              ),
            options.timeoutMs,
          )
        : null;
      const onAbort = () => stop(new ToolError("cancelled", `${tool} was cancelled.`));
      options.signal?.addEventListener("abort", onAbort, { once: true });

      child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
        buffered += chunk;
        let nl: number;
        while ((nl = buffered.indexOf("\n")) >= 0) {
          const line = buffered.slice(0, nl).trim();
          buffered = buffered.slice(nl + 1);
          if (!line) continue;
          try {
            const event = toolProgressSchema.safeParse(JSON.parse(line));
            if (event.success) options.onProgress?.(event.data);
          } catch {
            /* a stray print from a library: not a progress event */
          }
        }
      });
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
        stderr = (stderr + chunk).slice(-STDERR_KEEP);
      });
      child.on("error", (err: NodeJS.ErrnoException) => {
        if (timer) clearTimeout(timer);
        options.signal?.removeEventListener("abort", onAbort);
        reject(
          err.code === "ENOENT"
            ? new ToolError(
                "missing",
                `Python wasn't found at ${options.python}. Set PIPELINE_PYTHON to the environment that runs the local TTS service.`,
              )
            : err,
        );
      });
      child.on("close", (exit) => {
        if (timer) clearTimeout(timer);
        options.signal?.removeEventListener("abort", onAbort);
        if (ended) return reject(ended);
        if (exit === 0) return resolve();
        reject(
          exit === 2
            ? new ToolError("invalid", `${tool} rejected its job: ${reason(stderr)}`, stderr)
            : new ToolError("failed", `${tool} failed: ${reason(stderr)}`, stderr),
        );
      });
    });
    const parsed = schemas.output.safeParse(JSON.parse(await readFile(outputPath, "utf8")));
    if (!parsed.success)
      throw new ToolError("failed", `${tool} returned a result in an unexpected shape.`);
    return parsed.data as ToolOutput<T>;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
