/**
 * The only commands the Animation and Sound writers may run in their workspace (tools/check,
 * tools/still, tools/audit, tools/synth and tools/mixdown). Frames can be given as numbers, `s14` (a line's start), `s14:doubles` (a word,
 * as W() times it) or `1:23.5` (minutes and seconds).
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { VideoClock } from "@animatrix/shared";
import { audit, auditReport, bundleWorkspace, stills, typecheck } from "./render";
import { mixSummary, mixdown, runSynth } from "./sound";

const [command, dir, ...args] = process.argv.slice(2);
const options = { browserExecutable: process.env.ANIMATRIX_CHROME || null };
const soundTools = () => {
  const python = process.env.ANIMATRIX_PYTHON,
    pipelineDir = process.env.ANIMATRIX_PIPELINE_DIR;
  if (!python || !pipelineDir) throw new Error("The audio tools aren't set up for this workspace.");
  return { python, pipelineDir };
};

async function clock() {
  return JSON.parse(await readFile(join(dir!, "src/clock.json"), "utf8")) as VideoClock & {
    batches: { index: number; startF: number; endF: number }[];
  };
}

function frameOf(arg: string, c: VideoClock) {
  if (/^\d+$/.test(arg)) return Number(arg);
  const time = /^(\d+):(\d+(?:\.\d+)?)$/.exec(arg);
  if (time) return Math.round((Number(time[1]) * 60 + Number(time[2])) * c.fps);
  const [id, word] = arg.split(":");
  const line = c.lines.find((l) => l.id === id);
  if (!line) throw new Error(`Unknown frame "${arg}". Use 1200, s14, s14:word or 1:23.5.`);
  if (!word) return line.startF;
  const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const w = line.words.find((x) => clean(x.w) === clean(word));
  if (!w) throw new Error(`No "${word}" in ${id}: ${line.text}`);
  return Math.round((line.start + w.s) * c.fps);
}

async function main() {
  if (!dir) throw new Error("Usage: check|still|audit|synth|mixdown <workspace> [arguments]");
  if (command === "check") {
    const errors = await typecheck(dir);
    if (errors.length) {
      console.error(errors.join("\n"));
      process.exitCode = 1;
      return;
    }
    await bundleWorkspace(dir);
    console.warn("✓ types and bundle");
    return;
  }
  const c = await clock();
  if (command === "still") {
    if (!args.length) throw new Error("Give one or more frames: 1200, s14, s14:word or 1:23.5.");
    const frames = args.map((a) => frameOf(a, c));
    const serveUrl = await bundleWorkspace(dir);
    const files = await stills(serveUrl, frames, join(dir, "out/stills"), options);
    console.warn(files.map((f) => f.replace(dir + "/", "")).join("\n"));
    return;
  }
  if (command === "audit") {
    const [a, b] = args.length >= 2 ? [frameOf(args[0]!, c), frameOf(args[1]!, c)] : [0, c.totalFrames - 1]; // prettier-ignore
    const serveUrl = await bundleWorkspace(dir);
    const spans = await audit(serveUrl, a, b, options);
    console.warn(auditReport(spans));
    if (spans.length) process.exitCode = 1;
    return;
  }
  if (command === "synth") {
    const name = args[0] ?? "";
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name))
      throw new Error(
        "Give the script's name: ./tools/synth whooshes runs sound/synth/whooshes.py.",
      );
    const result = await runSynth(join(dir, "sound/synth", name + ".py"), join(dir, "sound/own"), soundTools()); // prettier-ignore
    console.warn(result.output || (result.ok ? "✓ synthesised into sound/own/" : "failed"));
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (command === "mixdown") {
    const result = await mixdown(dir, join(dir, "out/mix"), soundTools());
    const summary = mixSummary(result);
    await writeFile(join(dir, "out/mix/report.txt"), summary + "\n");
    console.warn(
      summary.split("\n").slice(0, 6).join("\n") + "\n(full report: out/mix/report.txt)",
    );
    return;
  }
  throw new Error(`Unknown command ${command}.`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 2;
});
