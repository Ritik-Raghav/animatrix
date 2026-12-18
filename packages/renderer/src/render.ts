import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { bundle } from "@remotion/bundler";
import {
  makeCancelSignal,
  renderFrames,
  renderMedia,
  renderStill,
  selectComposition,
  type BrowserLog,
  type OpenGlRenderer,
} from "@remotion/renderer";
import { studioProfile, type AuditIssue } from "@animatrix/shared";
import { RENDERER } from "./workspace";

const run = promisify(execFile);

export interface RenderOptions {
  /** A headless Chrome to use instead of Remotion's download (`ANIMATRIX_CHROME`). */
  browserExecutable?: string | null;
  signal?: AbortSignal;
  onLabels?: (frame: number, labels: string[]) => void;
  onProgress?: (fraction: number) => void;
}

/** Compile errors from `tsc` over the workspace, one line each, at most 50. */
export async function typecheck(dir: string): Promise<string[]> {
  const tsc = join(RENDERER, "../../node_modules/.bin/tsc");
  try {
    await run(tsc, ["--noEmit", "-p", join(dir, "tsconfig.json")], {
      cwd: dir,
      maxBuffer: 8 * 1024 * 1024,
      timeout: 300_000,
    });
    return [];
  } catch (err) {
    const out = (err as { stdout?: string }).stdout ?? "";
    const lines = out
      .split("\n")
      .filter((l) => /error TS\d+/.test(l))
      .map((l) => l.replace(dir + "/", "").slice(0, 500));
    return lines.length ? lines.slice(0, 50) : [String((err as Error).message).slice(0, 500)];
  }
}

/** Bundle the workspace for Chrome. `@kit` is the workspace's own read-only copy of the kit. */
export async function bundleWorkspace(dir: string, signal?: AbortSignal) {
  const outDir = join(dir, ".bundle");
  await rm(outDir, { recursive: true, force: true });
  if (signal?.aborted) throw signal.reason;
  return bundle({
    entryPoint: join(dir, "src/index.ts"),
    outDir,
    publicDir: join(dir, "public"),
    enableCaching: false,
    webpackOverride: (config) => ({
      ...config,
      resolve: {
        ...config.resolve,
        alias: { ...(config.resolve?.alias as object), "@kit": join(dir, "kit") },
      },
    }),
  });
}

/** Remotion takes its own cancel signal: bridge the job's. */
export const cancelOn = (signal?: AbortSignal) => {
  const { cancelSignal, cancel } = makeCancelSignal();
  if (signal?.aborted) cancel();
  else signal?.addEventListener("abort", cancel, { once: true });
  return cancelSignal;
};

/** GPU first, software GL when the GPU path fails (PLAYBOOK lesson 13, render_final.py). */
async function withGl<T>(work: (gl: OpenGlRenderer) => Promise<T>) {
  const [first, fallback] = studioProfile.render.gl;
  try {
    return await work(first);
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    return work(fallback);
  }
}

/** Still frames at half size (1920 × 1080 for a 4K composition), for the writer to look at. */
export async function stills(
  serveUrl: string,
  frames: number[],
  outDir: string,
  options: RenderOptions = {},
) {
  await mkdir(outDir, { recursive: true });
  const composition = await selectComposition({
    serveUrl,
    id: "Video",
    browserExecutable: options.browserExecutable ?? null,
  });
  const files: string[] = [];
  for (const frame of frames) {
    const f = Math.max(0, Math.min(composition.durationInFrames - 1, Math.round(frame)));
    const output = join(outDir, `f${String(f).padStart(6, "0")}.png`);
    await withGl((gl) =>
      renderStill({
        serveUrl,
        composition,
        frame: f,
        output,
        scale: 0.5,
        imageFormat: "png",
        overwrite: true,
        browserExecutable: options.browserExecutable ?? null,
        chromiumOptions: { gl },
        cancelSignal: cancelOn(options.signal),
      }),
    );
    files.push(output);
  }
  return files;
}

const fmt = (f: number) => {
  const s = f / studioProfile.fps;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;
};

/** Group frames with the same issue into spans, 12 frames apart at most, as tools/audit.py did. */
export function auditSpans(hits: { f: number; issues: string[] }[]): AuditIssue[] {
  const byIssue = new Map<string, number[]>();
  for (const h of hits)
    for (const issue of h.issues) byIssue.set(issue, [...(byIssue.get(issue) ?? []), h.f]);
  const spans: AuditIssue[] = [];
  for (const [issue, frames] of byIssue) {
    const fs = [...new Set(frames)].sort((a, b) => a - b);
    let a = fs[0]!,
      b = fs[0]!;
    for (const x of fs.slice(1)) {
      if (x - b <= 12) b = x;
      else {
        spans.push({ from: a, to: b, issue });
        a = b = x;
      }
    }
    spans.push({ from: a, to: b, issue });
  }
  return spans.sort((x, y) => x.from - y.from || x.issue.localeCompare(y.issue));
}

export const auditReport = (spans: AuditIssue[]) =>
  spans.length
    ? spans.map((s) => `${fmt(s.from)}–${fmt(s.to)}  f${s.from}-${s.to}  ${s.issue}`).join("\n") +
      `\n\n${spans.length} issue spans`
    : "✓ no overlaps, no off-screen text";

/**
 * The layout audit (PLAYBOOK section 11, `Audit.tsx`): every 6th frame of the range measures the
 * real boxes of visible text and marked diagram parts, without taking screenshots.
 */
export async function audit(
  serveUrl: string,
  startF: number,
  endF: number,
  options: RenderOptions = {},
): Promise<AuditIssue[]> {
  const inputProps = { audit: true, collectText: Boolean(options.onLabels) };
  const composition = await selectComposition({
    serveUrl,
    id: "Audit",
    inputProps,
    browserExecutable: options.browserExecutable ?? null,
  });
  const first = Math.ceil(startF / 6),
    last = Math.min(composition.durationInFrames - 1, Math.floor(endF / 6));
  const hits: { f: number; issues: string[] }[] = [];
  const onBrowserLog = (log: BrowserLog) => {
    const labels = /QC_TEXT (\{.*\})/.exec(log.text);
    if (labels && options.onLabels) {
      const record: unknown = JSON.parse(labels[1]!);
      if (
        record &&
        typeof record === "object" &&
        "f" in record &&
        typeof record.f === "number" &&
        "labels" in record &&
        Array.isArray(record.labels)
      )
        options.onLabels(
          record.f,
          record.labels.filter((l): l is string => typeof l === "string"),
        );
    }
    const m = /AUDIT (\{.*\})/.exec(log.text);
    if (m) hits.push(JSON.parse(m[1]!) as { f: number; issues: string[] });
  };
  const total = last - first + 1;
  await withGl((gl) => {
    hits.length = 0;
    return renderFrames({
      serveUrl,
      composition,
      inputProps,
      frameRange: [first, last],
      imageFormat: "none",
      outputDir: null,
      scale: 0.25,
      concurrency: 10,
      timeoutInMilliseconds: 120_000,
      onStart: () => {},
      onFrameUpdate: (done) => options.onProgress?.(done / total),
      onBrowserLog,
      browserExecutable: options.browserExecutable ?? null,
      chromiumOptions: { gl },
      cancelSignal: cancelOn(options.signal),
    });
  });
  return auditSpans(hits);
}

/** The batch preview: quarter size with the narration, as tools/preview.sh rendered it. */
export async function preview(
  serveUrl: string,
  startF: number,
  endF: number,
  output: string,
  options: RenderOptions & { scale?: number; crf?: number } = {},
) {
  const composition = await selectComposition({
    serveUrl,
    id: "Video",
    browserExecutable: options.browserExecutable ?? null,
  });
  await withGl((gl) =>
    renderMedia({
      serveUrl,
      composition,
      codec: "h264",
      outputLocation: output,
      frameRange: [startF, Math.min(endF, composition.durationInFrames - 1)],
      scale: options.scale ?? 0.25,
      crf: options.crf ?? studioProfile.previewCrf,
      audioCodec: "aac",
      audioBitrate: studioProfile.audio.bitrate,
      overwrite: true,
      concurrency: studioProfile.render.concurrency,
      browserExecutable: options.browserExecutable ?? null,
      chromiumOptions: { gl },
      onProgress: ({ progress }) => options.onProgress?.(progress),
      cancelSignal: cancelOn(options.signal),
    }),
  );
  return output;
}

/** A silent 16-bit mono WAV, the audio track of a clip that has no narration yet. */
export async function silentWav(path: string, seconds: number, rate = 8000) {
  const bytes = Math.ceil(seconds * rate) * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + bytes, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(bytes, 40);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.concat([header, Buffer.alloc(bytes)]));
  return path;
}
