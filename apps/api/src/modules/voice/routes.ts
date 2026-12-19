import { createHash, randomUUID } from "node:crypto";
import {
  AuthError,
  CredentialError,
  isAiError,
  NO_KEK_MESSAGE,
  ProviderUnavailable,
  RateLimitError,
} from "@animatrix/ai";
import {
  keyHint,
  sealSecret,
  secretContext,
  SecretError,
  type Keyring,
} from "@animatrix/ai/secrets";
import type { Database, Prisma, ProviderCredential } from "@animatrix/db";
import {
  createTtsProviderBodySchema,
  defaultVoiceSchema,
  pronunciationSchema,
  PREVIEW_TEXT,
  putDefaultVoiceBodySchema,
  putPronunciationsBodySchema,
  voicePreviewBodySchema,
  voiceProfileSchema,
  type DefaultVoice,
  type FieldError,
  type TtsJobData,
  type TtsProviderId,
  type TtsProviderView,
  type TtsTestResult,
  type VoiceSetup,
} from "@animatrix/shared";
import {
  applyPronunciations,
  ClipTooShort,
  measureClip,
  publicTtsRegistry,
  TTS_REGISTRY,
  ttsAdapterForCredential,
  type TtsAdapter,
  type TtsAdapterFactory,
} from "@animatrix/tts";
import express, { Router, type Request } from "express";
import { z } from "zod";
import { HttpError } from "../../errors";
import { resolveWorkspace } from "../ai/workspace";
import { detectHardware, type Hardware } from "@animatrix/ai/hardware";
import { localVoiceRouter } from "./local";

/** Puts a job on the `tts` queue. BullMQ in production, a fake in tests. */
export type EnqueueTtsJob = (data: TtsJobData) => Promise<void>;

export interface VoiceRouteDeps {
  db: Database;
  mode: "full" | "demo";
  keyring: Keyring | null;
  ttsUrl: string;
  enqueue: EnqueueTtsJob;
  createTtsAdapter?: TtsAdapterFactory;
  fetch?: typeof fetch;
  testTimeoutMs?: number;
  /** The data folder: where an installed local voice lives (AI providers → Voice). */
  dataDir?: string;
  detectHardware?: () => Promise<Hardware>;
  /** The creator's own voice environment (PIPELINE_PYTHON). */
  ownPython?: string | undefined;
  /** Starts the installed local voice server when it isn't answering. */
  ensureVoiceServer?: () => Promise<void>;
  localInstaller?: () => Promise<{ uv: string | null; python: string | null }>;
  localFreeMb?: (path: string) => Promise<number | null>;
}

const uuid = z.uuid();
const CLIP_LIMIT = "30mb";

function workspaceOf(req: Request): string {
  const id = resolveWorkspace(req.params.workspaceId as string | undefined);
  if (!id) throw HttpError.notFound("No workspace with that id.");
  return id;
}

export function toTtsView(row: ProviderCredential): TtsProviderView {
  return {
    id: row.id,
    provider: row.provider as TtsProviderId,
    label: row.label,
    keyHint: row.keyHint,
    baseUrl: row.baseUrl,
    status: row.status,
    statusDetail: row.statusDetail,
    lastTestedAt: row.lastTestedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function failure(err: unknown): Pick<TtsTestResult, "status" | "error" | "hint"> {
  if (err instanceof AuthError) return { status: "invalid", error: err.message };
  if (err instanceof RateLimitError) return { status: "rate_limited", error: err.message };
  if (err instanceof ProviderUnavailable)
    return { status: "unreachable", error: err.message, ...(err.hint ? { hint: err.hint } : {}) };
  if (isAiError(err)) return { status: "unreachable", error: err.message };
  return {
    status: "unreachable",
    error: "The provider gave an answer Animatrix didn't understand.",
  };
}

type Profile = Prisma.JsonObject & {
  voice?: Prisma.JsonValue;
  pronunciations?: Prisma.JsonValue;
  voiceProfile?: Prisma.JsonValue;
};

/** The voice part of the workspace profile, with anything malformed dropped. */
function setupOf(profile: Profile | null): VoiceSetup {
  const voice = defaultVoiceSchema.safeParse(profile?.voice);
  const entries = z.array(pronunciationSchema).safeParse(profile?.pronunciations);
  const measured = voiceProfileSchema.safeParse(profile?.voiceProfile);
  return {
    voice: voice.success ? voice.data : null,
    pronunciations: entries.success ? entries.data : [],
    profile: measured.success ? measured.data : null,
  };
}

/**
 * Voice providers and the workspace's voice (F05): connections, a default voice with its
 * settings, a pronunciation dictionary and a voice profile measured from a reference clip.
 */
export function voiceRouter(deps: VoiceRouteDeps): Router {
  const router = Router();
  const { db } = deps;

  if (deps.dataDir && deps.mode === "full")
    router.use(
      localVoiceRouter({
        db,
        enqueue: deps.enqueue,
        ttsUrl: deps.ttsUrl,
        dataDir: deps.dataDir,
        detectHardware: deps.detectHardware ?? (() => detectHardware()),
        ownPython: deps.ownPython,
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        ...(deps.localInstaller ? { installer: deps.localInstaller } : {}),
        ...(deps.localFreeMb ? { freeMb: deps.localFreeMb } : {}),
      }),
    );

  router.get("/voice/registry", (_req, res) => {
    res.set("Cache-Control", "no-store").json(publicTtsRegistry());
  });
  if (deps.mode === "demo") return router;

  async function profileOf(workspaceId: string): Promise<Profile> {
    const row = await db.workspace.findUnique({
      where: { id: workspaceId },
      select: { profile: true },
    });
    if (!row) throw HttpError.notFound("No workspace with that id.");
    return (row.profile as Profile | null) ?? {};
  }

  async function saveProfile(workspaceId: string, changes: Record<string, unknown>) {
    const profile: Record<string, unknown> = { ...(await profileOf(workspaceId)) };
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) delete profile[key];
      else profile[key] = value;
    }
    await db.workspace.update({
      where: { id: workspaceId },
      data: { profile: profile as Prisma.InputJsonObject },
    });
    return setupOf(profile as Profile);
  }

  async function credential(workspaceId: string, id: unknown) {
    const parsed = uuid.safeParse(id);
    const row = parsed.success
      ? await db.providerCredential.findFirst({
          where: { id: parsed.data, workspaceId, kind: "tts" },
        })
      : null;
    if (!row) throw HttpError.notFound("No voice provider with that id.");
    return row;
  }

  function adapter(row: ProviderCredential): TtsAdapter {
    try {
      return ttsAdapterForCredential(row, deps);
    } catch (err) {
      if (err instanceof CredentialError)
        throw err.reason === "no_kek"
          ? HttpError.unavailable(err.message)
          : HttpError.conflict(err.message);
      if (err instanceof SecretError) throw HttpError.conflict(`${err.message} Add the key again.`);
      throw err;
    }
  }

  router.get("/workspaces/:workspaceId/voice/providers", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const rows = await db.providerCredential.findMany({
      where: { workspaceId, kind: "tts" },
      orderBy: { createdAt: "asc" },
    });
    res.set("Cache-Control", "no-store").json({ providers: rows.map(toTtsView) });
  });

  router.post("/workspaces/:workspaceId/voice/providers", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const body = createTtsProviderBodySchema.parse(req.body);
    const entry = TTS_REGISTRY[body.provider];
    if (entry.auth === "apiKey" && !body.apiKey)
      throw HttpError.validation([
        { path: "apiKey", message: `Paste your ${entry.label} API key.` },
      ]);
    if (entry.auth === "none" && body.apiKey)
      throw HttpError.validation([
        { path: "apiKey", message: `${entry.label} doesn't use an API key.` },
      ]);
    if (entry.auth === "apiKey" && !deps.keyring) throw HttpError.unavailable(NO_KEK_MESSAGE);
    const existing = await db.providerCredential.findFirst({
      where: { workspaceId, kind: "tts", provider: body.provider },
    });
    if (existing) throw HttpError.conflict(`${entry.label} is already connected.`);
    const id = randomUUID();
    const sealed =
      body.apiKey && deps.keyring
        ? sealSecret(body.apiKey, deps.keyring, secretContext(workspaceId, id))
        : null;
    const row = await db.providerCredential.create({
      data: {
        id,
        workspaceId,
        kind: "tts",
        provider: body.provider,
        label: entry.label,
        ...(sealed ? { ...sealed, keyHint: keyHint(body.apiKey!) } : {}),
      },
    });
    res.status(201).json(toTtsView(row));
  });

  router.delete("/workspaces/:workspaceId/voice/providers/:providerId", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await credential(workspaceId, req.params.providerId);
    await db.providerCredential.delete({ where: { id: row.id } });
    // A default voice from this provider can't be used any more.
    const { voice } = setupOf(await profileOf(workspaceId));
    if (voice?.providerId === row.id) await saveProfile(workspaceId, { voice: undefined });
    res.status(204).end();
  });

  router.post("/workspaces/:workspaceId/voice/providers/:providerId/test", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await credential(workspaceId, req.params.providerId);
    const testedAt = new Date();
    let result: TtsTestResult;
    try {
      const report = await adapter(row).testConnection(
        AbortSignal.timeout(deps.testTimeoutMs ?? 20_000),
      );
      result = {
        status: "connected",
        latencyMs: report.latencyMs,
        voices: report.voices,
        testedAt: testedAt.toISOString(),
      };
    } catch (err) {
      if (err instanceof HttpError) throw err;
      result = { ...failure(err), voices: 0, testedAt: testedAt.toISOString() };
    }
    await db.providerCredential.update({
      where: { id: row.id },
      data: {
        status: result.status,
        statusDetail:
          result.status === "connected"
            ? `Connected in ${result.latencyMs} ms, ${result.voices} ${result.voices === 1 ? "voice" : "voices"}.`
            : (result.error ?? null),
        lastTestedAt: testedAt,
      },
    });
    res.set("Cache-Control", "no-store").json(result);
  });

  router.get("/workspaces/:workspaceId/voice/providers/:providerId/voices", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const row = await credential(workspaceId, req.params.providerId);
    try {
      const voices = await adapter(row).listVoices(
        AbortSignal.timeout(deps.testTimeoutMs ?? 20_000),
      );
      res.set("Cache-Control", "no-store").json({ voices });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      const { error, hint } = failure(err);
      throw HttpError.unavailable([error, hint].filter(Boolean).join(" "));
    }
  });

  router.get("/workspaces/:workspaceId/voice", async (req, res) => {
    const workspaceId = workspaceOf(req);
    res.set("Cache-Control", "no-store").json(setupOf(await profileOf(workspaceId)));
  });

  router.put("/workspaces/:workspaceId/voice/default", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const body = putDefaultVoiceBodySchema.parse(req.body);
    const row = await credential(workspaceId, body.providerId).catch(() => {
      throw HttpError.validation([
        { path: "providerId", message: "That voice provider isn't connected." },
      ]);
    });
    const voice: DefaultVoice = { ...body, provider: row.provider as TtsProviderId };
    res.json(await saveProfile(workspaceId, { voice }));
  });

  router.put("/workspaces/:workspaceId/voice/pronunciations", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const { entries } = putPronunciationsBodySchema.parse(req.body);
    const seen = new Map<string, number>();
    const errors: FieldError[] = [];
    entries.forEach((e, i) => {
      const key = e.word.toLowerCase().replace(/\s+/g, " ");
      if (seen.has(key))
        errors.push({ path: `entries.${i}.word`, message: `"${e.word}" is already listed.` });
      seen.set(key, i);
    });
    if (errors.length) throw HttpError.validation(errors, "Each word can be listed once.");
    res.json(await saveProfile(workspaceId, { pronunciations: entries }));
  });

  // A reference clip, sent as the raw request body (F05-T05).
  router.post(
    "/workspaces/:workspaceId/voice/profile",
    express.raw({ type: ["audio/*", "application/octet-stream"], limit: CLIP_LIMIT }),
    async (req, res) => {
      const workspaceId = workspaceOf(req);
      const bytes = req.body as unknown;
      if (!Buffer.isBuffer(bytes) || bytes.length === 0)
        throw HttpError.validation([{ path: "file", message: "Choose an audio file." }]);
      const fileName = z
        .string()
        .trim()
        .min(1)
        .max(200)
        .catch("Reference clip")
        .parse(req.query.name);
      let measured;
      try {
        measured = await measureClip(bytes, AbortSignal.timeout(60_000));
      } catch (err) {
        if (err instanceof ClipTooShort)
          throw HttpError.validation([{ path: "file", message: err.message }], err.message);
        if (err instanceof ProviderUnavailable) throw HttpError.unavailable(err.message);
        throw HttpError.validation(
          [
            {
              path: "file",
              message: "That file couldn't be read as audio. Try a WAV, FLAC or MP3.",
            },
          ],
          "That file couldn't be read as audio.",
        );
      }
      if (!measured.medianPitchHz)
        throw HttpError.validation(
          [
            {
              path: "file",
              message: "No speech was found in the clip. Use a clip of normal speech.",
            },
          ],
          "No speech was found in the clip.",
        );
      res.json(
        await saveProfile(workspaceId, {
          voiceProfile: { ...measured, fileName, measuredAt: new Date().toISOString() },
        }),
      );
    },
  );

  router.delete("/workspaces/:workspaceId/voice/profile", async (req, res) => {
    const workspaceId = workspaceOf(req);
    res.json(await saveProfile(workspaceId, { voiceProfile: undefined }));
  });

  // A ten-second preview: served from the cache, or made by a job on the `tts` queue.
  router.post("/workspaces/:workspaceId/voice/previews", async (req, res) => {
    const workspaceId = workspaceOf(req);
    const input = voicePreviewBodySchema.parse(req.body);
    const row = await credential(workspaceId, input.providerId);
    const { pronunciations } = setupOf(await profileOf(workspaceId));
    const text = applyPronunciations(input.text ?? PREVIEW_TEXT, pronunciations);
    if (text.length > 1000)
      throw HttpError.validation([], "Shorten the preview or its pronunciation entries.");
    const settingsKey = createHash("sha256")
      .update(JSON.stringify([row.provider, input.voiceId, input.settings, text]))
      .digest("hex");
    const cached = await db.voicePreview.findUnique({
      where: {
        providerCredentialId_voiceId_settingsKey: {
          providerCredentialId: row.id,
          voiceId: input.voiceId,
          settingsKey,
        },
      },
      select: { id: true, durationSec: true },
    });
    if (cached) {
      res.json({
        previewId: cached.id,
        durationSec: cached.durationSec,
        voiceId: input.voiceId,
        voiceName: input.voiceName,
      });
      return;
    }
    const jobId = randomUUID();
    await db.job.create({
      data: { id: jobId, queue: "tts", kind: "voice_preview", requestId: req.requestId },
    });
    try {
      await deps.enqueue({ kind: "voice_preview", jobId, workspaceId, input, text, settingsKey });
    } catch {
      await db.job.update({
        where: { id: jobId },
        data: {
          state: "failed",
          finishedAt: new Date(),
          error: { code: "queue", message: "The job queue isn't reachable." },
        },
      });
      throw HttpError.unavailable(
        "The job queue isn't reachable, so the preview can't start. Check that Redis is running.",
      );
    }
    res.status(202).json({ jobId });
  });

  router.get("/voice/previews/:previewId", async (req, res) => {
    const parsed = uuid.safeParse(req.params.previewId);
    const row = parsed.success
      ? await db.voicePreview.findUnique({
          where: { id: parsed.data },
          select: { audio: true },
        })
      : null;
    if (!row) throw HttpError.notFound("No preview with that id.");
    res
      .set("Cache-Control", "private, max-age=86400, immutable")
      .type("audio/wav")
      .send(Buffer.from(row.audio));
  });

  return router;
}
