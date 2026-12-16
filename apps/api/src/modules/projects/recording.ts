import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, open, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import type { Request } from "express";
import { z } from "zod";
import { recordingLimit } from "@animatrix/shared";
import type { LocalStorage } from "@animatrix/shared/storage";
import { HttpError } from "../../errors";

const probe = z.object({
  format: z.object({
    format_name: z.enum(["wav", "flac", "mp3"]),
    duration: z.coerce.number().positive(),
  }),
  streams: z
    .array(z.object({ codec_type: z.literal("audio"), sample_rate: z.coerce.number().min(16000) }))
    .length(1),
});
export async function saveRecording(req: Request, store: LocalStorage, key: string) {
  const path = store.path(key),
    tmp = path + ".part";
  const large = () => HttpError.validation([], "Choose a recording up to 500 MB.");
  if (Number(req.headers["content-length"]) > recordingLimit) throw large();
  await mkdir(dirname(path), { recursive: true });
  try {
    const file = await open(tmp, "wx");
    try {
      let bytes = 0;
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        if (!Buffer.isBuffer(chunk)) throw HttpError.validation([], "Send the recording as audio.");
        bytes += chunk.length;
        if (bytes > recordingLimit) throw large();
        await file.writeFile(chunk);
      }
    } finally {
      await file.close();
    }
    try {
      const { stdout } = await promisify(execFile)(
        "ffprobe",
        [
          "-v",
          "error",
          "-protocol_whitelist",
          "file",
          "-format_whitelist",
          "wav,mp3,flac",
          "-show_entries",
          "format=format_name,duration:stream=codec_type,sample_rate",
          "-of",
          "json",
          tmp,
        ],
        { timeout: 20000 },
      );
      probe.parse(JSON.parse(stdout));
    } catch {
      throw HttpError.validation(
        [],
        "Choose a WAV, FLAC or MP3 recording at 16 kHz or higher without video or artwork.",
      );
    }
    await rename(tmp, path);
  } finally {
    await rm(tmp, { force: true });
  }
}
