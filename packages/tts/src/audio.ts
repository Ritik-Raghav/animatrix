import { spawn } from "node:child_process";
import { ProviderUnavailable } from "@animatrix/ai";

/** Every adapter's output: 48 kHz, mono, 16-bit PCM WAV (F05-T01). */
export const OUTPUT_RATE = 48_000;

export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** The PCM bytes of the `data` chunk. */
  data: Buffer;
}

/** Wraps little-endian 16-bit PCM in a minimal RIFF/WAVE header. */
export function encodeWav(pcm: Buffer, sampleRate: number, channels = 1): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Reads the format and the PCM data of a WAV file, skipping chunks it doesn't need. */
export function parseWav(buf: Buffer): WavInfo {
  if (
    buf.length < 12 ||
    buf.toString("ascii", 0, 4) !== "RIFF" ||
    buf.toString("ascii", 8, 12) !== "WAVE"
  )
    throw new Error("Not a WAV file.");
  let offset = 12;
  let format: Omit<WavInfo, "data"> | null = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      format = {
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bitsPerSample: buf.readUInt16LE(body + 14),
      };
    } else if (id === "data") {
      if (!format) throw new Error("WAV data comes before its format.");
      return { ...format, data: buf.subarray(body, Math.min(buf.length, body + size)) };
    }
    offset = body + size + (size % 2);
  }
  throw new Error("WAV file has no audio data.");
}

/** 16-bit PCM to floats in [-1, 1). */
export function pcm16ToFloat(pcm: Buffer): Float32Array {
  const out = new Float32Array(Math.floor(pcm.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = pcm.readInt16LE(i * 2) / 32768;
  return out;
}

export function durationOf(wav: WavInfo): number {
  return wav.data.length / (wav.sampleRate * wav.channels * (wav.bitsPerSample / 8));
}

export const FFMPEG_HINT =
  "Install ffmpeg on the machine that runs the worker (for example, sudo dnf install ffmpeg), then try again.";

/** Runs ffmpeg with `input` on stdin and returns stdout. No shell; fixed arguments. */
export function runFfmpeg(args: string[], input: Buffer, signal?: AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args], {
      stdio: ["pipe", "pipe", "pipe"],
      ...(signal ? { signal } : {}),
    });
    const out: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", (e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT")
        reject(new ProviderUnavailable("ffmpeg isn't installed.", undefined, FFMPEG_HINT));
      else reject(e);
    });
    child.on("close", (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else
        reject(
          new Error(`ffmpeg couldn't read the audio: ${err.trim().split("\n").at(-1) ?? code}`),
        );
    });
    // A closed pipe (ffmpeg gave up early) surfaces through "close".
    child.stdin.on("error", () => undefined);
    child.stdin.end(input);
  });
}

export type AudioInput =
  | { kind: "file"; bytes: Buffer }
  | { kind: "pcm16"; bytes: Buffer; sampleRate: number; channels?: number };

/**
 * Converts any provider's audio to 48 kHz mono 16-bit WAV. `tempo` changes speed without
 * changing pitch, for providers that have no speed setting of their own.
 */
export async function toWav48kMono(
  input: AudioInput,
  options: { tempo?: number; signal?: AbortSignal } = {},
): Promise<Buffer> {
  const inArgs =
    input.kind === "pcm16"
      ? ["-f", "s16le", "-ar", String(input.sampleRate), "-ac", String(input.channels ?? 1)]
      : [];
  const filters = [
    ...(options.tempo && Math.abs(options.tempo - 1) > 1e-3 ? [`atempo=${options.tempo}`] : []),
    `aresample=${OUTPUT_RATE}`,
  ];
  const pcm = await runFfmpeg(
    [
      ...inArgs,
      "-i",
      "pipe:0",
      "-af",
      filters.join(","),
      "-ac",
      "1",
      "-ar",
      String(OUTPUT_RATE),
      "-f",
      "s16le",
      "-c:a",
      "pcm_s16le",
      "pipe:1",
    ],
    input.bytes,
    options.signal,
  );
  return encodeWav(pcm, OUTPUT_RATE, 1);
}
