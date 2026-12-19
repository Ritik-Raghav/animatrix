import { randomUUID } from "node:crypto";
import { removeFolders } from "../files";
import type { Database } from "@animatrix/db";
import {
  clipTitle,
  createSpeechBodySchema,
  defaultVoiceSchema,
  generateSpeechBodySchema,
  jobErrorSchema,
  pageQuerySchema,
  lineWarnings,
  pronunciationSchema,
  redoSpeechLineBodySchema,
  speechContentSchema,
  speechLines,
  type SpeechContent,
  type SpeechJob,
  type SpeechView,
  type StudioEvent,
} from "@animatrix/shared";
import type { LocalStorage } from "@animatrix/shared/storage";
import { Router, type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../errors";
import { resolveWorkspace } from "../ai/workspace";
import type { EventBus } from "../projects/events";

export interface SpeechRouteDeps {
  db: Database;
  mode: "full" | "demo";
  enqueue: (job: SpeechJob) => Promise<void>;
  storage?: LocalStorage;
  events: EventBus;
}

const uuid = z.uuid();
const ACTIVE = ["queued", "running"] as const;
const include = {
  jobs: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
    select: {
      id: true,
      state: true,
      progress: true,
      phase: true,
      error: true,
      result: true,
      createdAt: true,
    },
  },
};

type SpeechRow = {
  id: string;
  title: string;
  text: string;
  content: unknown;
  createdAt: Date;
  updatedAt: Date;
  jobs: {
    id: string;
    state: (typeof ACTIVE)[number] | "succeeded" | "failed" | "cancelled";
    progress: number;
    phase: string | null;
    error: unknown;
    result: unknown;
    createdAt: Date;
  }[];
};

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

const FILES = ["narration.wav", "narration.mp3"] as const;
const media = (id: string, buildId: string, file: (typeof FILES)[number]) =>
  `/api/v1/workspaces/current/speech/${id}/media/${buildId}/${file}`;

export function toSpeechView(row: SpeechRow): SpeechView {
  const content = speechContentSchema.parse(row.content);
  const audio = content.narration;
  const timed = new Map(audio?.lines.map((l) => [l.id, l]));
  const warnings = audio ? lineWarnings(audio) : {};
  const job = row.jobs[0];
  const redo = z.object({ lineId: z.uuid() }).safeParse(job?.result).data;
  return {
    id: row.id,
    title: row.title,
    text: row.text,
    pace: content.pace,
    takes: content.takes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    voiceName: audio?.voice.voiceName ?? null,
    audio: audio
      ? {
          wav: media(row.id, audio.buildId, "narration.wav"),
          mp3: media(row.id, audio.buildId, "narration.mp3"),
          duration: audio.duration,
          peaks: audio.peaks,
        }
      : null,
    outOfDate: Boolean(audio && audio.scriptId !== content.textId),
    words:
      audio && audio.scriptId === content.textId
        ? audio.lines.flatMap((l) => l.words.map((w) => ({ w: w.w, s: w.s + l.start, e: w.e + l.start }))) // prettier-ignore
        : [],
    lines: content.lines.map((l) => {
      const t = audio?.scriptId === content.textId ? timed.get(l.id) : undefined;
      return {
        id: l.id,
        text: l.text,
        start: t?.start ?? null,
        duration: t?.duration ?? null,
        warnings: t ? (warnings[l.id] ?? []) : [],
      };
    }),
    job: job
      ? {
          id: job.id,
          state: job.state,
          progress: job.progress,
          phase: job.phase,
          error: jobErrorSchema.nullable().catch(null).parse(job.error),
          createdAt: job.createdAt.toISOString(),
          lineId: redo?.lineId ?? null,
        }
      : null,
  };
}

/**
 * Text to speech on its own (outside a project): the workspace's default voice reads the text
 * with step 3's takes, checks and master. Jobs run on the `tts` queue.
 */
export function speechRouter(deps: SpeechRouteDeps): Router {
  const router = Router();
  const { db } = deps;
  if (deps.mode === "demo") return router;
  const path = "/workspaces/:workspaceId/speech";

  const publish = (workspaceId: string, event: StudioEvent) =>
    deps.events.publish(workspaceId, event).catch(() => undefined);

  async function speech(workspaceId: string, id: unknown) {
    const parsed = uuid.safeParse(id);
    const row = parsed.success
      ? await db.speech.findFirst({ where: { id: parsed.data, workspaceId, deletedAt: null }, include }) // prettier-ignore
      : null;
    if (!row) throw HttpError.notFound("No speech with that id.");
    return row as SpeechRow;
  }

  /** The saved default voice and the pronunciation dictionary (AI providers → Voice). */
  async function voiceOf(workspaceId: string) {
    const { profile } = await db.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { profile: true },
    });
    const settings = z
      .object({
        voice: defaultVoiceSchema,
        pronunciations: z.array(pronunciationSchema).default([]),
      })
      .safeParse(profile).data;
    if (!settings) throw HttpError.conflict("Save a default voice in AI providers → Voice first.");
    const provider = await db.providerCredential.findFirst({
      where: { id: settings.voice.providerId, workspaceId, kind: "tts" },
    });
    if (!provider)
      throw HttpError.conflict("The default voice's provider was removed. Choose a voice again.");
    return settings;
  }

  async function start(
    req: Request,
    workspaceId: string,
    speechId: string,
    request: SpeechJob["request"],
  ) {
    const { voice, pronunciations } = await voiceOf(workspaceId);
    const jobId = randomUUID();
    await db.$transaction(async (tx) => {
      // One job per speech at a time: a redo builds on the audio the last job made.
      const busy = await tx.job.count({ where: { speechId, state: { in: [...ACTIVE] } } });
      if (busy) throw HttpError.conflict("This speech is already being voiced. Wait or cancel it.");
      await tx.job.create({
        data: {
          id: jobId,
          speechId,
          queue: "tts",
          kind: "speech",
          requestId: req.requestId,
          ...(request.mode === "redo" ? { result: { lineId: request.lineId } } : {}),
        },
      });
      await tx.speech.update({ where: { id: speechId }, data: { updatedAt: new Date() } });
    });
    try {
      await deps.enqueue({
        kind: "speech",
        jobId,
        workspaceId,
        speechId,
        request,
        voice,
        pronunciations,
      });
    } catch {
      const error = { code: "queue", message: "The voice queue is unavailable." };
      await db.job.update({
        where: { id: jobId },
        data: { state: "failed", finishedAt: new Date(), error },
      });
      throw HttpError.unavailable(error.message);
    }
    void publish(workspaceId, { type: "speech", speechId, jobId, state: "queued" });
  }

  router.get(path, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const { page, pageSize } = pageQuerySchema.parse(req.query);
    const where = { workspaceId, deletedAt: null };
    const [rows, total] = await Promise.all([
      db.speech.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include,
      }),
      db.speech.count({ where }),
    ]);
    res
      .set("Cache-Control", "no-store")
      .json({ speeches: (rows as SpeechRow[]).map(toSpeechView), total });
  });

  router.post(path, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const body = createSpeechBodySchema.parse(req.body);
    await voiceOf(workspaceId);
    const content: SpeechContent = {
      textId: randomUUID(),
      lines: speechLines(body.text, randomUUID),
      pace: body.pace,
      takes: body.takes,
      narration: null,
    };
    const created = await db.speech.create({
      data: { workspaceId, title: body.title || clipTitle(body.text), text: body.text, content },
    });
    await start(req, workspaceId, created.id, { mode: "generate", takes: body.takes });
    res.status(202).json(toSpeechView(await speech(workspaceId, created.id)));
  });

  router.get(`${path}/:speechId`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    res.set("Cache-Control", "no-store").json(toSpeechView(await speech(workspaceId, req.params.speechId))); // prettier-ignore
  });

  router.post(`${path}/:speechId/generate`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await speech(workspaceId, req.params.speechId);
    const body = generateSpeechBodySchema.parse(req.body);
    const content = speechContentSchema.parse(row.content);
    if (row.jobs[0] && ACTIVE.some((s) => s === row.jobs[0]!.state))
      throw HttpError.conflict("This speech is already being voiced. Wait or cancel it.");
    const text = body.text ?? row.text;
    const changed = text !== row.text || (body.pace && body.pace !== content.pace);
    const next: SpeechContent = {
      ...content,
      ...(changed ? { textId: randomUUID(), lines: speechLines(text, randomUUID) } : {}),
      pace: body.pace ?? content.pace,
      takes: body.takes ?? content.takes,
    };
    await db.speech.update({ where: { id: row.id }, data: { text, content: next } });
    await start(req, workspaceId, row.id, { mode: "generate", takes: next.takes });
    res.status(202).json(toSpeechView(await speech(workspaceId, row.id)));
  });

  router.post(`${path}/:speechId/redo`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await speech(workspaceId, req.params.speechId);
    const { lineId } = redoSpeechLineBodySchema.parse(req.body);
    const content = speechContentSchema.parse(row.content);
    if (!content.narration || content.narration.scriptId !== content.textId)
      throw HttpError.conflict("Voice the current text first.");
    if (!content.lines.some((l) => l.id === lineId))
      throw HttpError.validation([], "Choose a line of this speech.");
    await start(req, workspaceId, row.id, { mode: "redo", lineId, takes: content.takes });
    res.status(202).json(toSpeechView(await speech(workspaceId, row.id)));
  });

  router.post(`${path}/:speechId/cancel`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await speech(workspaceId, req.params.speechId);
    await db.job.updateMany({
      where: { speechId: row.id, state: { in: [...ACTIVE] } },
      data: { state: "cancelled", finishedAt: new Date() },
    });
    void publish(workspaceId, { type: "speech", speechId: row.id, state: "cancelled" });
    res.json(toSpeechView(await speech(workspaceId, row.id)));
  });

  router.delete(`${path}/:speechId`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await speech(workspaceId, req.params.speechId);
    await db.$transaction([
      db.job.updateMany({
        where: { speechId: row.id, state: { in: [...ACTIVE] } },
        data: { state: "cancelled", finishedAt: new Date() },
      }),
      db.speech.delete({ where: { id: row.id } }),
    ]);
    // A cancelled job may still be writing; the worker removes anything it leaves behind.
    const freedBytes = await removeFolders(deps.storage, [`speech/${row.id}`], req.log);
    void publish(workspaceId, { type: "speech", speechId: row.id, state: "deleted" });
    res.json({ freedBytes });
  });

  router.get(`${path}/:speechId/media/:buildId/:file`, async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await speech(workspaceId, req.params.speechId);
    const audio = speechContentSchema.parse(row.content).narration;
    const file = z.enum(FILES).safeParse(req.params.file);
    if (!audio || !file.success || req.params.buildId !== audio.buildId || !deps.storage)
      throw HttpError.notFound("No audio with that name.");
    const key = `speech/${row.id}/${audio.buildId}/${file.data}`;
    if (!(await deps.storage.exists(key))) throw HttpError.notFound("The audio file is missing.");
    if (req.query.download === "1") {
      const name = row.title.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "speech"; // prettier-ignore
      res.attachment(`${name}.${file.data.split(".")[1]}`);
    }
    res
      .set("Cache-Control", "private, no-store")
      .type(file.data.endsWith(".mp3") ? "audio/mpeg" : "audio/wav")
      .sendFile(deps.storage.path(key), { dotfiles: "allow" });
  });

  return router;
}
