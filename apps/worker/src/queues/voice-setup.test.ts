import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runVoiceSetup, type RunLines } from "./voice-setup";
import type { TtsProcessorDeps } from "./tts";

const QWEN = "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice";
const WHISPER = "openai/whisper-large-v3-turbo";
let root: string;
let cache: string;
const previousCache = process.env.HF_HUB_CACHE;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "voice-setup-"));
  cache = join(root, "hub");
  process.env.HF_HUB_CACHE = cache;
});
afterAll(async () => {
  process.env.HF_HUB_CACHE = previousCache;
  await rm(root, { recursive: true, force: true });
});

async function putModel(id: string) {
  const snapshot = join(cache, `models--${id.replace("/", "--")}`, "snapshots", "main");
  await mkdir(snapshot, { recursive: true });
  await writeFile(join(snapshot, "config.json"), "{}");
}

/** A Python that answers every import check. */
async function fakePython(path: string) {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, "#!/bin/sh\nexit 0\n");
  await chmod(path, 0o755);
}

function harness(dataDir: string, ownPython = "python3") {
  const commands: string[] = [];
  const updates: Record<string, unknown>[] = [];
  const runLines: RunLines = async (command, args, { onLine }) => {
    commands.push([command, ...args].join(" "));
    if (command === "uv" && args[0] === "venv") await fakePython(join(args.at(-1)!, "bin/python"));
    const fetch = args.findIndex((a) => a.endsWith("fetch_model.py"));
    if (fetch >= 0) {
      onLine?.(JSON.stringify({ done: 50, total: 100 }));
      await putModel(args[fetch + 1]!);
      onLine?.(JSON.stringify({ done: 100, total: 100, path: "/x" }));
    }
  };
  const db = {
    job: {
      updateMany: (q: { data: Record<string, unknown> }) => {
        updates.push(q.data);
        return Promise.resolve({ count: 1 });
      },
      findUnique: () => Promise.resolve({ state: "running" }),
    },
  };
  const deps = {
    db,
    logger: pino({ level: "silent" }),
    keyring: null,
    ttsUrl: "http://127.0.0.1:8765",
    ollamaUrl: "http://127.0.0.1:11434",
    redis: {},
    pipeline: { python: ownPython, dataDir, dir: "" },
    fetch: () => Promise.resolve(Response.json({ state: "ready", model: "Qwen" })),
    runLines,
    installer: () => Promise.resolve({ uv: "uv", python: null }),
  } as unknown as TtsProcessorDeps & { runLines: RunLines };
  return { deps, commands, updates };
}

const job = { kind: "voice_setup" as const, jobId: "j1", workspaceId: "w1" };

describe("installing the local voice", () => {
  beforeEach(() => rm(cache, { recursive: true, force: true }));

  it("builds the environment with uv, downloads only missing models and records the install", async () => {
    const dataDir = join(root, "a");
    await putModel(QWEN);
    const { deps, commands, updates } = harness(dataDir);
    await runVoiceSetup(deps, job, new AbortController().signal);

    expect(commands[0]).toMatch(/^uv venv --python 3\.12 .*voice-runtime\/env$/);
    expect(commands[1]).toContain("requirements-torch.txt --index-url https://download.pytorch.org/whl/cu128"); // prettier-ignore
    expect(commands[2]).toContain("requirements.txt");
    // Qwen was already in the cache: only Whisper downloads.
    expect(commands.filter((c) => c.includes("fetch_model.py"))).toEqual([expect.stringContaining(WHISPER)]); // prettier-ignore
    const state = JSON.parse(await readFile(join(dataDir, "voice-runtime/state.json"), "utf8")) as { python: string; downloaded: string[] }; // prettier-ignore
    expect(state.python).toMatch(/voice-runtime\/env\/bin\/python$/);
    expect(state.downloaded).toEqual([WHISPER]);
    const phases = updates.map((u) => u.phase).filter(Boolean);
    expect(phases).toContain("Downloading PyTorch with CUDA (about 3 GB)");
    expect(phases).toContain("Downloading Whisper large-v3 turbo (1.6 GB)");
    expect(updates.at(-1)).toMatchObject({ state: "succeeded", progress: 100, phase: "Ready" });
  });

  it("uses the creator's own environment and changes nothing of theirs", async () => {
    const dataDir = join(root, "b");
    const own = join(root, "own/bin/python");
    await fakePython(own);
    const { deps, commands, updates } = harness(dataDir, own);
    await runVoiceSetup(deps, job, new AbortController().signal);
    expect(commands.every((c) => c.startsWith(own))).toBe(true);
    expect(commands).toHaveLength(2);
    await expect(readFile(join(dataDir, "voice-runtime/state.json"))).rejects.toThrow();
    expect(updates.at(-1)).toMatchObject({ state: "succeeded" });
  });

  it("explains a failed download and keeps what finished", async () => {
    const dataDir = join(root, "c");
    const { deps, updates } = harness(dataDir);
    deps.runLines = async (command, args) => {
      if (command !== "uv") throw new Error("python exited with 1: ConnectionError");
      if (args[0] === "venv") await fakePython(join(args.at(-1)!, "bin/python"));
    };
    await expect(runVoiceSetup(deps, job, new AbortController().signal)).rejects.toThrow(/ConnectionError/); // prettier-ignore
    expect(updates.at(-1)).toMatchObject({
      state: "failed",
      error: { hint: expect.stringContaining("finished parts are kept") },
    });
  });
});
