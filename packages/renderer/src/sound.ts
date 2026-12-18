import { execFile } from "node:child_process";
import {
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  readlink,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { RENDERER } from "./workspace";

const run = promisify(execFile);

/** The Python with numpy, scipy, soundfile and librosa (PIPELINE_PYTHON) and the audio tools' folder. */
export interface SoundTools {
  python: string;
  pipelineDir: string;
}

/** One sound the Sound model can place, as `sound/library.json` lists it. */
export interface LibrarySound {
  name: string;
  kind: "music" | "sfx";
  path: string;
  duration: number | null;
  /** Measurements for placement: onset, peak and loudness; a music map for tracks. */
  meta: Record<string, unknown>;
  /** Title, creator, page and licence; `own` for sounds synthesised here. */
  credit: { title: string; creator: string; page: string; licence: string };
}

const inside = (dir: string, path: string) => {
  const r = relative(dir, path);
  return r === "" || (!r.startsWith("..") && !isAbsolute(r));
};

/** Every symlink between the Python path and the real interpreter, so the sandbox can recreate them. */
async function pythonMounts(python: string) {
  const venv = resolve(dirname(python), "..");
  const real = await realpath(python);
  const base = resolve(dirname(real), "..");
  const links: [string, string][] = [];
  let hop = python;
  for (let i = 0; i < 10; i++) {
    const stat = await lstat(hop).catch(() => null);
    if (!stat?.isSymbolicLink()) break;
    let target = resolve(dirname(hop), await readlink(hop));
    if (!inside(venv, hop) && !inside(base, hop)) links.push([target, hop]);
    // A link can point through a linked folder (uv's "cpython-3.12-…" → "cpython-3.12.15-…").
    const folder = dirname(target),
      real = await realpath(folder);
    if (real !== folder && !inside(venv, folder) && !inside(base, folder)) {
      links.push([real, folder]);
      target = join(real, basename(target));
    }
    hop = target;
  }
  return { venv, base, links };
}

/**
 * Run a synthesis script with bubblewrap: no network, no home folder, the system and the Python read-only, the
 * kit read-only, and only the output folder writable (PLAYBOOK: "our own syntheses, no licence").
 */
export async function runSynth(
  script: string,
  outDir: string,
  tools: SoundTools,
  signal?: AbortSignal,
) {
  await mkdir(outDir, { recursive: true });
  const { venv, base, links } = await pythonMounts(tools.python);
  const args = [
    "--unshare-all",
    "--die-with-parent",
    "--new-session",
    "--clearenv",
    ...[
      "--ro-bind",
      "/usr",
      "/usr",
      "--symlink",
      "usr/lib",
      "/lib",
      "--symlink",
      "usr/lib64",
      "/lib64",
    ],
    ...["--symlink", "usr/bin", "/bin", "--ro-bind", venv, venv, "--ro-bind", base, base],
    ...links.flatMap(([target, link]) => ["--symlink", target, link]),
    ...[
      "--ro-bind",
      join(RENDERER, "sound-kit"),
      "/work/kit",
      "--ro-bind",
      script,
      "/work/script.py",
    ],
    ...["--bind", outDir, "/work/out", "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp"],
    ...["--setenv", "PYTHONPATH", "/work/kit", "--setenv", "HOME", "/tmp"],
    ...["--setenv", "OMP_NUM_THREADS", "4", "--chdir", "/work"],
    tools.python,
    "/work/script.py",
    "/work/out",
  ];
  try {
    if (process.env.ANIMATRIX_DEBUG_SYNTH) console.warn(JSON.stringify(args));
    const { stdout } = await run("bwrap", args, {
      timeout: 5 * 60_000,
      maxBuffer: 4 * 1024 * 1024,
      ...(signal ? { signal } : {}),
    });
    return { ok: true as const, output: stdout.slice(-4000) };
  } catch (err) {
    const e = err as { stderr?: string; stdout?: string; message: string };
    return {
      ok: false as const,
      output: ((e.stdout ?? "") + (e.stderr ?? e.message)).slice(-4000),
    };
  }
}

/** Run one of the audio tools (`python -m animatrix_tools <tool>`) and return its result. */
export async function pipelineTool<T>(
  tool: string,
  job: unknown,
  tools: SoundTools,
  signal?: AbortSignal,
): Promise<T> {
  const dir = join(tmpdir(), `animatrix-${tool}-${process.pid}-${Date.now()}`);
  await mkdir(dir, { recursive: true });
  try {
    await writeFile(join(dir, "in.json"), JSON.stringify(job));
    await run(
      tools.python,
      ["-m", "animatrix_tools", tool, "--input", join(dir, "in.json"), "--output", join(dir, "out.json")], // prettier-ignore
      {
        cwd: tools.pipelineDir,
        timeout: 30 * 60_000,
        maxBuffer: 16 * 1024 * 1024,
        ...(signal ? { signal } : {}),
      },
    ).catch((err: { stderr?: string; message: string }) => {
      const reason = (err.stderr ?? "").trim().split("\n").at(-1) || err.message;
      throw new Error(`${tool} failed: ${reason}`);
    });
    return JSON.parse(await readFile(join(dir, "out.json"), "utf8")) as T;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export interface CueSheets {
  sfx: { hits?: unknown[]; beds?: unknown[] } & Record<string, unknown>;
  music: { regions: unknown[] } & Record<string, unknown>;
}

export interface MixResult {
  wav: string;
  stems: Record<string, string>;
  lufs: number;
  tp: number;
  duration: number;
  report: { t: number; kind: string; sound: string; cue: string; lvl: number; peak: number }[];
  meta: Record<string, Record<string, unknown>>;
  masking: { speechWindows: number; sfxClosePct: number; sfxWorst: { t: number; gap: number }[]; musicUnder?: number[] }; // prettier-ignore
  warnings: string[];
  mux?: string;
}

/** The sounds a workspace can use: the library plus what was synthesised in `sound/own`. */
export async function workspaceSounds(dir: string) {
  const library = JSON.parse(
    await readFile(join(dir, "sound/library.json"), "utf8").catch(() => "[]"),
  ) as LibrarySound[];
  const own = await readdir(join(dir, "sound/own")).catch(() => [] as string[]);
  const sounds: Record<string, { path: string; meta?: Record<string, unknown> }> = {};
  const music: Record<string, string> = {};
  for (const s of library)
    if (s.kind === "music") music[s.name] = s.path;
    else sounds[s.name] = { path: s.path, meta: s.meta };
  for (const f of own.filter((f) => f.endsWith(".wav")))
    sounds[f.slice(0, -4)] = { path: join(dir, "sound/own", f) };
  return { library, sounds, music, own: own.filter((f) => f.endsWith(".wav")).map((f) => f.slice(0, -4)) }; // prettier-ignore
}

/** Mix the workspace's cue sheets with its narration (video-studio's mix.py), optionally into a video. */
export async function mixdown(
  dir: string,
  outDir: string,
  tools: SoundTools,
  options: { mux?: string; signal?: AbortSignal } = {},
) {
  const raw = JSON.parse(await readFile(join(dir, "src/clock.json"), "utf8")) as {
    lines: { start: number; end: number }[];
  };
  // The mix places each line's slice of the master: its length is end − start on the video's clock.
  const clock = {
    ...raw,
    lines: raw.lines.map((l) => ({ ...l, duration: Math.round((l.end - l.start) * 1000) / 1000 })),
  };
  const read = async (name: string) =>
    JSON.parse(await readFile(join(dir, "sound", name), "utf8").catch(() => "null")) as unknown;
  const { sounds, music } = await workspaceSounds(dir);
  return pipelineTool<MixResult>(
    "mix",
    {
      clock,
      narration: join(dir, "public/narration.wav"),
      sfxCues: (await read("sfx_cues.json")) ?? { hits: [] },
      musicCues: await read("music_cues.json"),
      sounds,
      music,
      outDir,
      ...(options.mux ? { mux: options.mux } : {}),
    },
    tools,
    options.signal,
  );
}

export const mixSummary = (r: MixResult) =>
  [
    `final_mix.wav: ${r.lufs.toFixed(1)} LUFS integrated, true peak ${r.tp.toFixed(1)} dBTP, ${r.duration.toFixed(2)} s`,
    `effects within 6 LU of the voice in ${r.masking.sfxClosePct.toFixed(2)} % of speech (target under 1 %)`,
    r.masking.musicUnder?.length
      ? `music under the voice while it speaks, 5/25/50/75/95 %: ${r.masking.musicUnder.join(", ")} dB (target 18–22)`
      : "no music",
    ...r.warnings.map((w) => `! ${w}`),
    "",
    ...r.report.map(
      (e) =>
        `${Math.floor(e.t / 60)}:${(e.t % 60).toFixed(2).padStart(5, "0")}  ${e.kind.padEnd(5)} ${e.sound.padEnd(22)} ${e.cue.padEnd(26)} ${String(e.lvl).padStart(5)} ${e.peak.toFixed(1)}`,
    ),
  ].join("\n");

/**
 * Add the Sound step's part to a project's workspace: the synthesis kit and video 4's sound as reference
 * (read-only copies), the library list and this run's instructions. The designer's own files in sound/ stay.
 */
export async function prepareSound(dir: string, library: LibrarySound[], task: string) {
  for (const part of ["sound-kit", "sound-reference"]) {
    await rm(join(dir, part), { recursive: true, force: true });
    await cp(join(RENDERER, part), join(dir, part), { recursive: true });
  }
  await mkdir(join(dir, "sound/synth"), { recursive: true });
  await mkdir(join(dir, "sound/own"), { recursive: true });
  await mkdir(join(dir, "out/mix"), { recursive: true });
  await writeFile(join(dir, "sound/library.json"), JSON.stringify(library, null, 1) + "\n");
  await writeFile(join(dir, "SOUND.md"), task);
}

/** The designer's files, read back after a run. Missing or broken files come back as null. */
export async function readSound(dir: string) {
  const json = async (name: string) => {
    try {
      return JSON.parse(await readFile(join(dir, "sound", name), "utf8")) as unknown;
    } catch {
      return null;
    }
  };
  return {
    plan: await readFile(join(dir, "sound/PLAN.md"), "utf8").catch(() => ""),
    sfx: await json("sfx_cues.json"),
    music: await json("music_cues.json"),
    picks: await json("picks.json"),
  };
}
