import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { LOCAL_VOICE_MODELS, type TtsJobData } from "@animatrix/shared";
import {
  ensureVoiceServer,
  forgetPython,
  installer,
  modelInstalled,
  pythonReady,
  readRuntime,
  runtimeDir,
  serverStatus,
  VOICE_SERVER_DIR,
  voicePython,
  writeRuntime,
} from "@animatrix/tts/runtime";
import { UnrecoverableError } from "bullmq";
import { eased } from "../progress";
import type { TtsProcessorDeps } from "./tts";

type SetupJob = Extract<TtsJobData, { kind: "voice_setup" }>;

class SetupFailure extends Error {
  constructor(
    message: string,
    readonly hint?: string,
  ) {
    super(message);
  }
}

/** A command's output, line by line; the last lines of its errors on failure. */
export type RunLines = (
  command: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv; signal: AbortSignal; onLine?: (line: string) => void },
) => Promise<void>;

const runLines: RunLines = (command, args, { env, signal, onLine }) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: { ...process.env, ...env }, signal });
    const tail: string[] = [];
    const read = (chunk: Buffer) => {
      for (const line of chunk.toString().split(/\r?\n|\r/)) {
        if (!line.trim()) continue;
        tail.push(line);
        if (tail.length > 12) tail.shift();
        onLine?.(line);
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} exited with ${code}: ${tail.join(" | ")}`)),
    );
  });

const TORCH_INDEX = "https://download.pytorch.org/whl/cu128";

/**
 * Installs the local voice (AI providers → Voice): a Python environment with PyTorch and the
 * voice packages, unless one is already there; then the voice and Whisper models into the
 * shared cache, skipping any already downloaded; then a check that the voice server answers.
 */
export async function runVoiceSetup(
  deps: TtsProcessorDeps & { runLines?: RunLines; installer?: typeof installer },
  data: SetupJob,
  signal: AbortSignal,
) {
  const { db } = deps;
  const exec = deps.runLines ?? runLines;
  const dataDir = deps.pipeline?.dataDir;
  if (!dataDir) throw new UnrecoverableError("The worker has no data folder.");
  const claimed = await db.job.updateMany({
    where: { id: data.jobId, state: "queued" },
    data: { state: "running", startedAt: new Date(), attempts: { increment: 1 } },
  });
  if (!claimed.count) return;
  const cancel = new AbortController();
  const stop = AbortSignal.any([cancel.signal, signal]);
  const poll = setInterval(() => {
    void db.job
      .findUnique({ where: { id: data.jobId }, select: { state: true } })
      .then((j) => j?.state !== "running" && cancel.abort())
      .catch(() => undefined);
  }, 2000);
  let sent = -1,
    sentLabel = "",
    label = "",
    timer: ReturnType<typeof setInterval> | undefined;
  const write = (n: number) => {
    const pct = Math.max(sent, Math.min(99, Math.round(n)));
    if (pct === sent && label === sentLabel) return;
    sent = pct;
    sentLabel = label;
    void db.job
      .updateMany({
        where: { id: data.jobId, state: "running" },
        data: { progress: pct, phase: label.slice(0, 160) },
      })
      .catch(() => undefined);
  };
  /** A phase from `from` to `to`; with `expect` seconds, the bar creeps while it can't count. */
  const phase = (text: string, from: number, to: number, expect?: number) => {
    clearInterval(timer);
    label = text;
    write(from);
    if (expect) {
      const started = performance.now();
      timer = setInterval(
        () => write(from + (to - from) * eased((performance.now() - started) / 1000, expect)),
        2000,
      );
    }
    return (f: number) => write(from + (to - from) * Math.max(0, Math.min(1, f)));
  };

  const dir = runtimeDir(dataDir);
  const envDir = join(dir, "env");
  const downloaded: string[] = [];
  try {
    let runtime = await voicePython(dataDir, deps.pipeline?.python);
    let python = runtime?.python ?? join(envDir, "bin/python");
    if (!runtime) {
      const tools = await (deps.installer ?? installer)();
      if (!tools.uv && !tools.python)
        throw new SetupFailure(
          "Building the voice environment needs uv (or Python 3.10 to 3.13).",
          "Install uv from docs.astral.sh/uv, then install again.",
        );
      phase("Creating the Python environment", 1, 4, 30);
      await rm(envDir, { recursive: true, force: true });
      if (tools.uv) await exec("uv", ["venv", "--python", "3.12", envDir], { signal: stop });
      else await exec("python3", ["-m", "venv", envDir], { signal: stop });
      const pip = (args: string[]) =>
        tools.uv
          ? exec("uv", ["pip", "install", "--python", python, ...args], { signal: stop })
          : exec(python, ["-m", "pip", "install", "--progress-bar", "off", ...args], { signal: stop }); // prettier-ignore
      phase("Downloading PyTorch with CUDA (about 3 GB)", 4, 40, 6 * 60);
      await pip(["-r", join(VOICE_SERVER_DIR, "requirements-torch.txt"), "--index-url", TORCH_INDEX]); // prettier-ignore
      phase("Installing the voice and audio packages", 40, 50, 2 * 60);
      await pip(["-r", join(VOICE_SERVER_DIR, "requirements.txt")]);
      forgetPython(python);
      if (!(await pythonReady(python)))
        throw new SetupFailure("The voice environment installed but doesn't start.", "Check the worker's log, then install again."); // prettier-ignore
      runtime = { python, source: "managed" };
    }
    python = runtime.python;

    const missing = [];
    for (const m of LOCAL_VOICE_MODELS) if (!(await modelInstalled(m.id))) missing.push(m);
    const total = missing.reduce((n, m) => n + m.downloadGb, 0);
    let before = 0;
    for (const m of missing) {
      const from = 50 + (45 * before) / total;
      const to = 50 + (45 * (before + m.downloadGb)) / total;
      const step = phase(`Downloading ${m.label} (${m.downloadGb} GB)`, from, to);
      await exec(python, [join(VOICE_SERVER_DIR, "fetch_model.py"), m.id], {
        signal: stop,
        env: { HF_HUB_OFFLINE: "0" },
        onLine: (line) => {
          try {
            const p = JSON.parse(line) as { done?: number; total?: number };
            if (p.total) step((p.done ?? 0) / p.total);
          } catch {
            // Not a progress line.
          }
        },
      });
      downloaded.push(m.id);
      before += m.downloadGb;
    }

    if (runtime.source === "managed") {
      const previous = await readRuntime(dataDir);
      await writeRuntime(dataDir, {
        python,
        installedAt: new Date().toISOString(),
        downloaded: [...new Set([...(previous?.downloaded ?? []), ...downloaded])],
      });
    }
    phase("Starting the voice server", 96, 99, 20);
    const url = deps.ttsUrl;
    await ensureVoiceServer({ url, dataDir, ...(deps.fetch ? { fetch: deps.fetch } : {}) });
    const status = await serverStatus(url, deps.fetch);
    clearInterval(timer);
    await db.job.updateMany({
      where: { id: data.jobId, state: "running" },
      data: {
        state: "succeeded",
        progress: 100,
        phase: status ? "Ready" : "Installed",
        finishedAt: new Date(),
        result: { python, downloaded, server: Boolean(status) },
      },
    });
  } catch (err) {
    clearInterval(timer);
    if (cancel.signal.aborted) return;
    deps.logger.error({ err, jobId: data.jobId }, "voice setup failed");
    const error =
      err instanceof SetupFailure
        ? { code: "voice_setup", message: err.message, ...(err.hint ? { hint: err.hint } : {}) }
        : {
            code: "voice_setup",
            message: `Installing stopped: ${String((err as Error).message).slice(0, 300)}`,
            hint: "Check the internet connection and free disk space, then install again; finished parts are kept.",
          };
    await db.job.updateMany({
      where: { id: data.jobId, state: "running" },
      data: { state: "failed", finishedAt: new Date(), error },
    });
    throw new UnrecoverableError(error.message);
  } finally {
    clearInterval(poll);
  }
}
