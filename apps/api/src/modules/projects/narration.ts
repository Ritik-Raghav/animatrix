import type { Database } from "@animatrix/db";
import { z } from "zod";
import {
  defaultVoiceSchema,
  narrationSchema,
  narrationWarnings,
  pronunciationSchema,
  scriptContentSchema,
  type NarrationJob,
  type NarrationRequest,
} from "@animatrix/shared";
import type { ProjectRow } from "./views";
import { HttpError } from "../../errors";

export function source(row: ProjectRow) {
  const script = row.steps.find((s) => s.kind === "script");
  const version = script?.artefacts[0]?.currentVersion;
  if (script?.state !== "locked" || !version)
    throw HttpError.conflict("Approve and lock the script first.");
  return version;
}
export function currentAudio(row: ProjectRow) {
  const audio = narrationSchema.safeParse(
    row.steps.find((s) => s.kind === "voice")?.artefacts[0]?.currentVersion?.content,
  ).data;
  if (!audio || audio.scriptId !== source(row).id)
    throw HttpError.conflict("Generate narration from the current locked script first.");
  return audio;
}
export function reviewAudio(row: ProjectRow, reasons: Record<string, string>) {
  const audio = currentAudio(row);
  const keys = Object.keys(narrationWarnings(audio));
  if (keys.some((k) => !reasons[k]?.trim()))
    throw HttpError.validation([], "Explain each flagged take or replace it before locking.");
  return { ...audio, overrides: Object.fromEntries(keys.map((k) => [k, reasons[k]!])) };
}
export async function narrationJob(
  db: Database,
  row: ProjectRow,
  request: NarrationRequest,
  jobId: string,
): Promise<NarrationJob> {
  const script = source(row);
  if (request.mode === "recording") {
    if (
      request.recordingIds.length !== 1 &&
      request.recordingIds.length !== scriptContentSchema.parse(script.content).lines.length
    )
      throw HttpError.validation([], "Record each locked line or upload one complete recording.");
    return {
      kind: "narration",
      workspaceId: row.workspaceId,
      projectId: row.id,
      stepId: row.steps.find((s) => s.kind === "voice")!.id,
      request,
      jobId,
      voice: { provider: "recording", voiceName: "My voice" },
      pronunciations: [],
    };
  }
  const existing = request.mode === "generate" ? null : currentAudio(row);
  if (
    request.mode === "redo" &&
    !scriptContentSchema.parse(script.content).lines.some((l) => l.id === request.lineId)
  )
    throw HttpError.validation([], "Select a line in the locked script.");
  if (
    request.mode === "pick" &&
    !existing?.tracks.some((t) => t.takes.some((x) => x.id === request.takeId))
  )
    throw HttpError.validation([], "Select a take in this version.");
  if (existing?.voice.provider === "recording")
    throw HttpError.conflict("Upload or record a new version to replace this recording.");
  const { profile } = await db.workspace.findUniqueOrThrow({
    where: { id: row.workspaceId },
    select: { profile: true },
  });
  const settings =
    existing ??
    z
      .object({
        voice: defaultVoiceSchema,
        pronunciations: z.array(pronunciationSchema).default([]),
      })
      .safeParse(profile).data;
  if (!settings) throw HttpError.conflict("Save a default voice on AI providers first.");
  return {
    kind: "narration",
    workspaceId: row.workspaceId,
    projectId: row.id,
    stepId: row.steps.find((s) => s.kind === "voice")!.id,
    request,
    jobId,
    voice: settings.voice,
    pronunciations: settings.pronunciations,
  };
}
