import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, open, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import type { Request } from "express";
import { z } from "zod";
import { recordingLimit } from "@animatrix/shared";
import type { LocalStorage } from "@animatrix/shared/storage";
import { HttpError } from "../../errors";

const format = z.object({
  format_name: z.enum(["wav", "flac", "mp3"]),
  duration: z.coerce.number().positive(),
});
const audio = z.object({
  codec_type: z.literal("audio"),
  sample_rate: z.coerce.number().min(16000),
});
const probe = z.object({ format, streams: z.array(audio).length(1) });
/** A downloaded MP3 may carry its cover art as a second, attached-picture stream. */
const withArtwork = z.object({
  format,
  streams: z
    .array(
      z.union([
        audio,
        z.object({
          codec_type: z.literal("video"),
          disposition: z.object({ attached_pic: z.literal(1) }),
        }),
      ]),
    )
    .refine((s) => s.filter((x) => x.codec_type === "audio").length === 1),
});
export async function saveRecording(
  req: Request,
  store: LocalStorage,
  key: string,
  options: { limit?: number; artwork?: boolean; what?: string } = {},
) {
  const limit = options.limit ?? recordingLimit,
    what = options.what ?? "recording";
  const path = store.path(key),
    tmp = path + ".part";
  const large = () =>
    HttpError.validation([], `Choose a ${what} up to ${Math.round(limit / 1_000_000)} MB.`);
  if (Number(req.headers["content-length"]) > limit) throw large();
  await mkdir(dirname(path), { recursive: true });
  try {
    const file = await open(tmp, "wx");
    try {
      let bytes = 0;
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        if (!Buffer.isBuffer(chunk)) throw HttpError.validation([], `Send the ${what} as audio.`);
        bytes += chunk.length;
        if (bytes > limit) throw large();
        await file.writeFile(chunk);
      }
    } finally {
      await file.close();
    }
    let found: z.infer<typeof format>;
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
          "format=format_name,duration:stream=codec_type,sample_rate:stream_disposition=attached_pic",
          "-of",
          "json",
          tmp,
        ],
        { timeout: 20000 },
      );
      found = (options.artwork ? withArtwork : probe).parse(JSON.parse(stdout)).format;
    } catch {
      throw HttpError.validation(
        [],
        options.artwork
          ? `Choose a WAV, FLAC or MP3 ${what} at 16 kHz or higher.`
          : "Choose a WAV, FLAC or MP3 recording at 16 kHz or higher without video or artwork.",
      );
    }
    await rename(tmp, path);
    return found;
  } finally {
    await rm(tmp, { force: true });
  }
}
