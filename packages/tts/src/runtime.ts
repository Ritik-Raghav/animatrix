import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

/*
 * The local voice on this computer (AI providers → Voice → Local voice): a Python environment,
 * two models in the shared Hugging Face cache, and the voice server, which the app starts when
 * it needs it. Either Animatrix installed them (its own environment under the data folder) or
 * the creator set them up (PIPELINE_PYTHON). Node-only: not exported from the package root.
 */

/** The repository's voice server and audio tools; set explicitly in a bundled build (Docker). */
const SERVICES = resolve(dirname(fileURLToPath(import.meta.url)), "../../../services");
export const VOICE_SERVER_DIR = process.env.VOICE_SERVER_DIR || join(SERVICES, "voice-server");
export const PIPELINE_DIR = process.env.PIPELINE_DIR || join(SERVICES, "pipeline-py");

export const runtimeDir = (dataDir: string) => join(dataDir, "voice-runtime");
const stateFile = (dataDir: string) => join(runtimeDir(dataDir), "state.json");

const stateSchema = z.object({
  python: z.string(),
  installedAt: z.string(),
  /** Models this installer downloaded (and may remove on uninstall). */
  downloaded: z.array(z.string()).default([]),
});
export type RuntimeState = z.infer<typeof stateSchema>;

export async function readRuntime(dataDir: string): Promise<RuntimeState | null> {
  try {
    return stateSchema.parse(JSON.parse(await readFile(stateFile(dataDir), "utf8")));
  } catch {
    return null;
  }
}

/** The installed environment's Python, read synchronously (for config getters). */
export function managedPython(dataDir: string): string | null {
  try {
    const state = stateSchema.parse(JSON.parse(readFileSync(stateFile(dataDir), "utf8")));
    return existsSync(state.python) ? state.python : null;
  } catch {
    return null;
  }
}

export async function writeRuntime(dataDir: string, state: RuntimeState) {
  mkdirSync(runtimeDir(dataDir), { recursive: true });
  await writeFile(stateFile(dataDir), JSON.stringify(state, null, 2) + "\n");
}

/** The shared Hugging Face cache (HF_HUB_CACHE, HF_HOME/hub or ~/.cache/huggingface/hub). */
export function hubCache(env: NodeJS.ProcessEnv = process.env) {
  return (
    env.HF_HUB_CACHE ||
    join(env.HF_HOME || join(env.XDG_CACHE_HOME || join(homedir(), ".cache"), "huggingface"), "hub")
  );
}

/** Whether a model is fully in the cache: a snapshot with files, and no half-written blobs. */
export async function modelInstalled(id: string, cache = hubCache()) {
  const folder = join(cache, `models--${id.replace("/", "--")}`);
  try {
    const snapshots = await readdir(join(folder, "snapshots"));
    const files = await Promise.all(
      snapshots.map((s) => readdir(join(folder, "snapshots", s)).catch(() => [])),
    );
    if (!files.some((f) => f.length)) return false;
    const blobs = await readdir(join(folder, "blobs")).catch(() => []);
    return !blobs.some((b) => b.endsWith(".incomplete"));
  } catch {
    return false;
  }
}

const run = (command: string, args: string[], timeout = 30_000) =>
  new Promise<string>((ok, fail) =>
    execFile(command, args, { timeout, maxBuffer: 1 << 20 }, (err, out) =>
      err ? fail(new Error(`${command} failed`, { cause: err })) : ok(out),
    ),
  );

/** True when this Python can run the voice server and the audio tools. */
const checked = new Map<string, Promise<boolean>>();
export function pythonReady(python: string) {
  if (!checked.has(python))
    checked.set(
      python,
      run(python, ["-c", "import torch, torchaudio, qwen_tts, transformers, librosa, fastapi, uvicorn"], 60_000) // prettier-ignore
        .then(() => true)
        .catch(() => false),
    );
  return checked.get(python)!;
}
export const forgetPython = (python?: string) =>
  python ? checked.delete(python) : checked.clear();

/** The Python the local voice runs in: Animatrix's own install, else the creator's own. */
export async function voicePython(
  dataDir: string,
  own = process.env.PIPELINE_PYTHON,
): Promise<{ python: string; source: "managed" | "own" } | null> {
  const managed = await readRuntime(dataDir);
  if (managed && existsSync(managed.python)) return { python: managed.python, source: "managed" };
  if (own && own !== "python3" && (await pythonReady(own))) return { python: own, source: "own" };
  return null;
}

/** What answers at the voice URL, if anything. */
export async function serverStatus(url: string, fetcher: typeof fetch = fetch) {
  try {
    const res = await fetcher(`${url.replace(/\/+$/, "")}/api/status`, {
      signal: AbortSignal.timeout(2_000),
    });
    if (!res.ok) return null;
    return z
      .object({
        state: z.string(),
        model: z.string().optional(),
        server: z.string().optional(),
        /** The card the server runs on (the voice container reports it). */
        gpu: z.object({ name: z.string(), vram_mb: z.number() }).nullable().optional(),
      })
      .parse(await res.json());
  } catch {
    return null;
  }
}

const LOCAL = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
let starting: Promise<void> | null = null;

/**
 * Starts the repository's voice server when nothing answers at `url` and a local voice is
 * installed. It runs detached and exits by itself when idle, so the API and the worker can
 * both call this: a second start finds the port taken and the first server answering.
 */
export function ensureVoiceServer(options: {
  url: string;
  dataDir: string;
  fetch?: typeof fetch;
  waitMs?: number;
}): Promise<void> {
  starting ??= (async () => {
    const { url, dataDir } = options;
    if (await serverStatus(url, options.fetch)) return;
    const target = new URL(url);
    if (!LOCAL.has(target.hostname)) return;
    const runtime = await voicePython(dataDir);
    if (!runtime || !existsSync(join(VOICE_SERVER_DIR, "server.py"))) return;
    const dir = runtimeDir(dataDir);
    mkdirSync(dir, { recursive: true });
    const log = openSync(join(dir, "server.log"), "a");
    const child = spawn(runtime.python, [join(VOICE_SERVER_DIR, "server.py")], {
      detached: true,
      stdio: ["ignore", log, log],
      env: {
        ...process.env,
        TTS_HOST: target.hostname.replace(/^\[|\]$/g, ""),
        TTS_PORT: target.port || "80",
        VOICE_OUTPUT_DIR: join(dir, "outputs"),
        PIPELINE_DIR,
      },
    });
    child.unref();
    const deadline = Date.now() + (options.waitMs ?? 30_000);
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
      if (await serverStatus(url, options.fetch)) return;
      if (child.exitCode !== null) break;
    }
  })().finally(() => {
    starting = null;
  });
  return starting;
}

/** Free space on the disk that holds `path` (or its nearest existing parent), in MB. */
export async function freeMb(path: string): Promise<number | null> {
  const { statfs } = await import("node:fs/promises");
  let p = path;
  while (!existsSync(p) && dirname(p) !== p) p = dirname(p);
  try {
    const s = await statfs(p);
    return Math.round((s.bavail * s.bsize) / 1024 / 1024);
  } catch {
    return null;
  }
}

/** A Python 3.10–3.13 to build the environment with: uv (which can fetch one) or python3. */
export async function installer(): Promise<{ uv: string | null; python: string | null }> {
  const uv = await run("uv", ["--version"], 5_000).then(
    () => "uv",
    () => null,
  );
  const python = await run("python3", ["-c", "import sys;print(sys.version_info[:2])"], 5_000)
    .then((out) => (/\(3, 1[0-3]\)/.test(out) ? "python3" : null))
    .catch(() => null);
  return { uv, python };
}

export const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );
