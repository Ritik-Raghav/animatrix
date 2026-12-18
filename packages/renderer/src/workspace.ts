import {
  chmod,
  copyFile,
  cp,
  mkdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { studioProfile, type BatchRange, type VideoClock } from "@animatrix/shared";

/** The renderer package: its kit, reference scenes, fonts and installed modules. */
export const RENDERER = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Files Animatrix owns in a workspace. They're rewritten before every check. */
export const FIXED = ["src/index.ts", "src/Root.tsx", "src/timing.ts", "src/clock.json"];

export interface WorkspaceInput {
  /** An absolute folder for this project, kept between batches. */
  dir: string;
  format: "explainer" | "short";
  clock: VideoClock;
  batches: BatchRange[];
  /** The locked narration master (WAV). */
  narration: string;
  /** Everything the writer should know about the video, as data. */
  brief: unknown;
  /** The batch's instructions (TASK.md). */
  task: string;
  /** A headless Chrome for the tools, instead of Remotion's download. */
  chrome?: string | null;
  /** The audio tools, for the Sound step's synth and mixdown commands. */
  sound?: { python: string; pipelineDir: string } | null;
}

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

async function copyIfChanged(from: string, to: string) {
  const [a, b] = await Promise.all([stat(from), stat(to).catch(() => null)]);
  if (b && b.size === a.size && b.mtimeMs >= a.mtimeMs) return;
  await copyFile(from, to);
}

/** The timing module the scenes import: video 4's `timing.ts` API on this project's clock. */
export function timingModule(format: "explainer" | "short") {
  const [w, h] = studioProfile.final;
  const [width, height] = format === "short" ? [h, w] : [w, h];
  return `// Fixed by Animatrix from the approved timing: rewritten before every check, so edits here are lost.
// The narration is the master clock (PLAYBOOK section 4). Time every animation to a word, never to fixed seconds.
import clock from './clock.json';

export const FPS = ${studioProfile.fps};
/** The render size. Scenes draw in the STAGE's logical space (an SVG viewBox) and scale up. */
export const WIDTH = ${width};
export const HEIGHT = ${height};
export const STAGE = {w: ${width / 2}, h: ${height / 2}};
export const VERTICAL = ${format === "short"};

export type Word = {w: string; s: number; e: number};
export type Line = {
  id: string;
  section: string;
  text: string;
  /** Seconds on the video's clock. */
  start: number;
  end: number;
  startF: number;
  endF: number;
  sourceStart: number;
  /** Seconds from the line's start. */
  words: Word[];
};

export const LINES: Line[] = clock.lines;
/** The ${studioProfile.titleCardSeconds} s title card after the cold open (null for a Short). */
export const TITLE: {after: string; startF: number; endF: number} | null = clock.title;
/** The ${studioProfile.endScreenSeconds} s end screen after the last line: a subscribe button and 2 video slots. */
export const END_SCREEN: {startF: number; endF: number} | null = clock.endScreen;
export const TOTAL_FRAMES: number = clock.totalFrames;
export const BATCHES: {index: number; firstLine: string; lastLine: string; startF: number; endF: number; sections: string[]}[] =
  clock.batches;

const CUES: {name: string; line: string; word: string; frame: number}[] = clock.cues;
const BY_ID = Object.fromEntries(LINES.map((l) => [l.id, l]));
const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^\\p{L}\\p{N}'-]/gu, '');

export const line = (id: string): Line => {
  const l = BY_ID[id];
  if (!l) throw new Error(\`Unknown line \${id}\`);
  return l;
};

/** Frame where line \`id\` starts (+ offset seconds). */
export const L = (id: string, offset = 0) => Math.round((line(id).start + offset) * FPS);
/** Frame where line \`id\` ends (+ offset seconds). */
export const LE = (id: string, offset = 0) => Math.round((line(id).end + offset) * FPS);

/** Frame where the \`nth\` occurrence of \`word\` in line \`id\` starts, leading the sound by \`lead\` s (an editor's cut). */
export const W = (id: string, word: string, nth = 1, lead = ${studioProfile.cueLead}) => {
  const l = line(id);
  const w = l.words.filter((x) => norm(x.w) === norm(word))[nth - 1];
  if (!w) throw new Error(\`Word "\${word}" #\${nth} not found in \${id}: \${l.text}\`);
  return Math.max(0, Math.round((l.start + w.s - lead) * FPS));
};

/** Frame where the \`nth\` occurrence of \`word\` in line \`id\` ends. */
export const WE = (id: string, word: string, nth = 1) => {
  const l = line(id);
  const w = l.words.filter((x) => norm(x.w) === norm(word))[nth - 1];
  if (!w) throw new Error(\`Word "\${word}" #\${nth} not found in \${id}\`);
  return Math.round((l.start + w.e) * FPS);
};

/** Frame of a named cue from Timing, with the same lead as W. */
export const CUE = (name: string, lead = ${studioProfile.cueLead}) => {
  const c = CUES.find((x) => x.name === name);
  if (!c) throw new Error(\`Unknown cue \${name}\`);
  return Math.max(0, c.frame - Math.round(lead * FPS));
};

export const sec = (s: number) => Math.round(s * FPS);
`;
}

const tsconfig = {
  compilerOptions: {
    target: "ES2022",
    module: "ES2022",
    moduleResolution: "bundler",
    jsx: "react-jsx",
    strict: true,
    skipLibCheck: true,
    esModuleInterop: true,
    resolveJsonModule: true,
    lib: ["DOM", "ES2022"],
    types: [],
    noEmit: true,
    paths: { "@kit/*": ["./kit/*"] },
  },
  include: ["src", "kit"],
};

/** A command the writer may run: a fixed script calling this package's command line. */
function tool(dir: string, command: string, env: Record<string, string | null | undefined>) {
  const tsx = join(RENDERER, "node_modules/.bin/tsx");
  const exports = Object.entries(env)
    .filter(([, v]) => v)
    .map(([k, v]) => `export ${k}="${v}"\n`)
    .join("");
  return `#!/bin/sh
# Fixed by Animatrix.
${exports}exec "${tsx}" "${join(RENDERER, "src/cli.ts")}" ${command} "${dir}" "$@"
`;
}

/** Create or refresh a project's Remotion workspace. Scenes the writer made are kept. */
export async function prepareWorkspace(input: WorkspaceInput) {
  const { dir } = input;
  await mkdir(join(dir, "src/scenes"), { recursive: true });
  await mkdir(join(dir, "out"), { recursive: true });
  await mkdir(join(dir, "brief"), { recursive: true });
  await mkdir(join(dir, "tools"), { recursive: true });
  // The kit and the reference are read-only for the writer: fresh copies every run.
  for (const part of ["kit", "reference"]) {
    await rm(join(dir, part), { recursive: true, force: true });
    await cp(join(RENDERER, part), join(dir, part), { recursive: true });
  }
  await cp(join(RENDERER, "public"), join(dir, "public"), { recursive: true });
  await copyIfChanged(input.narration, join(dir, "public/narration.wav"));
  if (!(await exists(join(dir, "node_modules"))))
    await symlink(join(RENDERER, "node_modules"), join(dir, "node_modules"), "dir");
  await writeFile(join(dir, "tsconfig.json"), JSON.stringify(tsconfig, null, 2) + "\n");
  await writeFixed(input);
  const video = join(dir, "src/Video.tsx");
  if (!(await exists(video))) await copyFile(join(RENDERER, "template/src/Video.tsx"), video);
  await writeFile(join(dir, "brief/project.json"), JSON.stringify(input.brief, null, 2) + "\n");
  await writeFile(join(dir, "TASK.md"), input.task);
  const env = {
    ANIMATRIX_CHROME: input.chrome,
    ANIMATRIX_PYTHON: input.sound?.python,
    ANIMATRIX_PIPELINE_DIR: input.sound?.pipelineDir,
  };
  for (const name of ["check", "still", "audit", "synth", "mixdown"]) {
    const path = join(dir, "tools", name);
    await writeFile(path, tool(dir, name, env));
    await chmod(path, 0o755);
  }
}

/** Rewrite the files Animatrix owns, in case the writer changed them. */
export async function writeFixed(
  input: Pick<WorkspaceInput, "dir" | "format" | "clock" | "batches">,
) {
  const { dir } = input;
  for (const name of ["index.ts", "Root.tsx"])
    await writeFile(
      join(dir, "src", name),
      await readFile(join(RENDERER, "template/src", name), "utf8"),
    );
  await writeFile(join(dir, "src/timing.ts"), timingModule(input.format));
  await writeFile(
    join(dir, "src/clock.json"),
    JSON.stringify({ ...input.clock, batches: input.batches }) + "\n",
  );
}
