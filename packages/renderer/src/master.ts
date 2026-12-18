import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { renderMedia, selectComposition } from "@remotion/renderer";
import {
  studioProfile,
  studioRenderPlan,
  renderSpecification,
  type RenderPreset,
} from "@animatrix/shared";
import { cancelOn, stills } from "./render";

const run = promisify(execFile);
async function digest(file: string) {
  const hash = createHash("sha256");
  for await (const part of createReadStream(file)) {
    if (!Buffer.isBuffer(part)) throw Error("Invalid render bytes");
    hash.update(part);
  }
  return hash.digest("hex");
}
export async function chunkValid(file: string, count: number, signal?: AbortSignal) {
  try {
    const { stdout } = await run(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-count_packets",
        "-show_entries",
        "stream=nb_read_packets",
        "-of",
        "csv=p=0",
        file,
      ],
      { signal },
    );
    return (
      Number(stdout) === count &&
      (await digest(file)) === (await readFile(file + ".sha256", "utf8"))
    );
  } catch {
    return false;
  }
}

export async function renderMaster(input: {
  serveUrl: string;
  out: string;
  cache: string;
  mix: string;
  preset: RenderPreset;
  totalFrames: number;
  vertical: boolean;
  browserExecutable: string | null;
  signal: AbortSignal;
  phase: (label: string, from: number, to: number) => void;
  fraction: (n: number) => void;
  fallback: (chunk: number) => void;
}) {
  const {
    serveUrl,
    out,
    cache,
    mix,
    preset,
    totalFrames,
    vertical,
    browserExecutable,
    signal,
    phase,
    fraction,
  } = input;
  const spec = renderSpecification(preset, totalFrames, vertical);
  const { width, height, fps, frames } = spec;
  const { chunks, muxFlags, gl } = studioRenderPlan(totalFrames / studioProfile.fps, vertical, fps);
  const profile = studioProfile.render;
  const composition = await selectComposition({
    serveUrl,
    id: fps === 30 ? "Video30" : "Video",
    browserExecutable,
  });
  const scale = width / composition.width;
  if (
    composition.durationInFrames !== totalFrames ||
    composition.fps !== fps ||
    composition.height * scale !== height
  )
    throw Error("The composition does not match the approved clock.");
  const software: number[] = [];
  const list: string[] = [];
  let reused = 0;
  await mkdir(cache, { recursive: true });
  await mkdir(out, { recursive: true });
  const started = performance.now();
  let rendered = 0;
  for (const [i, { start, end }] of chunks.entries()) {
    signal.throwIfAborted();
    const file = join(cache, "part-" + i + ".mp4");
    list.push("file 'part-" + i + ".mp4'", "duration " + ((end - start + 1) / fps).toFixed(9));
    const count = end - start + 1;
    const speed = rendered
      ? " · " + ((rendered * 1000) / (performance.now() - started)).toFixed(1) + " fps"
      : "";
    phase(
      "Rendering chunk " + (i + 1) + " of " + chunks.length + speed,
      5 + (65 * start) / frames,
      5 + (65 * (end + 1)) / frames,
    );
    if (await chunkValid(file, count, signal)) {
      reused++;
      fraction(1);
      continue;
    }
    const tmp = join(out, "partial.mp4");
    for (const backend of gl) {
      signal.throwIfAborted();
      try {
        await renderMedia({
          serveUrl,
          composition,
          frameRange: [start, end],
          scale,
          muted: true,
          codec: profile.codec,
          pixelFormat: profile.pixelFormat,
          crf: profile.crf,
          x264Preset: profile.preset,
          colorSpace: profile.colorSpace,
          imageFormat: "jpeg",
          jpegQuality: profile.jpegQuality,
          concurrency: profile.concurrency,
          outputLocation: tmp,
          overwrite: true,
          chromiumOptions: { gl: backend },
          browserExecutable,
          cancelSignal: cancelOn(signal),
          onProgress: ({ progress }) => fraction(progress),
        });
        await writeFile(tmp + ".sha256", await digest(tmp));
        if (!(await chunkValid(tmp, count, signal))) throw Error("Incomplete chunk " + (i + 1));
        await rename(tmp, file);
        await rename(tmp + ".sha256", file + ".sha256");
        break;
      } catch (err) {
        if (signal.aborted || backend === gl[1]) throw err;
        software.push(i + 1);
        input.fallback(i + 1);
      }
    }
    rendered += count;
  }
  phase("Joining the picture and approved mix", 70, 74);
  const master = join(out, "master.mp4");
  const manifest = join(cache, "chunks.txt");
  await writeFile(manifest, list.join("\n") + "\n");
  // Explicit chunk durations keep millisecond MP4 rounding from accumulating at joins.
  const base = ["-nostdin", "-v", "error", "-y"];
  await run(
    "ffmpeg",
    [
      ...base,
      "-f",
      "concat",
      "-safe",
      "1",
      "-i",
      manifest,
      "-i",
      mix,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-af",
      "apad",
      "-t",
      (frames / fps).toFixed(9),
      ...muxFlags,
      master,
    ],
    { signal },
  );
  phase("Making the review copy", 74, 80);
  if (Math.max(width, height) === studioProfile.proxy[0]) {
    const { link, rm } = await import("node:fs/promises");
    await rm(join(out, "proxy.mp4"), { force: true });
    await link(master, join(out, "proxy.mp4"));
  } else
    await run(
      "ffmpeg",
      [
        ...base,
        "-i",
        master,
        "-vf",
        "scale=iw/2:ih/2",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        String(studioProfile.previewCrf),
        "-c:a",
        "copy",
        "-movflags",
        "+faststart",
        join(out, "proxy.mp4"),
      ],
      { signal },
    );
  phase("Comparing both sides of each join", 80, 86);
  const joins = chunks.slice(1).map((c) => c.start);
  const references = [
    ...new Set(joins.flatMap((j) => [j - 2, j - 1, j, j + 1]).filter((f) => f >= 0 && f < frames)),
  ];
  if (references.length)
    await stills(
      serveUrl,
      references.map((f) => (f * 60) / fps),
      join(out, "stills"),
      { signal, browserExecutable },
    );
  return {
    ...spec,
    preset,
    bytes: (await stat(master)).size,
    chunks: chunks.length,
    reused,
    software,
    joins,
  };
}
