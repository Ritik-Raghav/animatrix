import type { pipelineConfig } from "../config";
import type { runTool } from "../runners/python";
import type { Publish } from "../events";
import { narrationJobSchema, speechJobSchema } from "@animatrix/shared";
import { runNarration } from "./narration";
import { runSpeech } from "./speech";
import { runVoiceSetup } from "./voice-setup";
import { CredentialError, isAiError, ProviderUnavailable, unloadOllamaModels } from "@animatrix/ai";
import { SecretError, type Keyring } from "@animatrix/ai/secrets";
import type { Database } from "@animatrix/db";
import {
  ttsJobDataSchema,
  type JobError,
  type TtsJobData,
  type TtsProviderId,
  type VoicePreviewResult,
} from "@animatrix/shared";
import { TTS_REGISTRY, ttsAdapterForCredential, type TtsAdapterFactory } from "@animatrix/tts";
import { UnrecoverableError, type Job } from "bullmq";
import type { Redis } from "ioredis";
import type { Logger } from "pino";
import { GpuBusy, withGpuLock } from "../gpu-lock";

export interface TtsProcessorDeps {
  db: Database;
  pipeline?: ReturnType<typeof pipelineConfig>;
  tool?: typeof runTool;
  publish?: Publish;
  logger: Logger;
  keyring: Keyring | null;
  ttsUrl: string;
  ollamaUrl: string;
  /** A plain Redis connection for the GPU lock. */
  redis: Redis;
  createTtsAdapter?: TtsAdapterFactory;
  fetch?: typeof fetch;
  /** Starts the installed local voice server when it isn't answering. */
  ensureVoiceServer?: () => Promise<void>;
}

class JobFailure extends Error {
  constructor(readonly error: JobError) {
    super(error.message);
  }
}

function describeFailure(err: unknown): JobError {
  if (err instanceof JobFailure) return err.error;
  if (err instanceof GpuBusy) return { code: "gpu_busy", message: err.message };
  if (err instanceof CredentialError) return { code: err.reason, message: err.message };
  if (err instanceof SecretError)
    return { code: "secret", message: `${err.message} Add the key again.` };
  if (isAiError(err))
    return {
      code: err.code,
      message: err.message,
      ...(err instanceof ProviderUnavailable && err.hint ? { hint: err.hint } : {}),
    };
  return {
    code: "internal",
    message: "Something went wrong making the preview. It has been logged.",
  };
}

async function preview(
  deps: TtsProcessorDeps,
  data: Extract<TtsJobData, { kind: "voice_preview" }>,
  signal: AbortSignal,
): Promise<VoicePreviewResult> {
  const row = await deps.db.providerCredential.findFirst({
    where: { id: data.input.providerId, workspaceId: data.workspaceId, kind: "tts" },
  });
  if (!row)
    throw new JobFailure({ code: "no_provider", message: "That voice provider isn't connected." });
  const adapter = ttsAdapterForCredential(row, deps);
  const synthesize = () =>
    adapter.synthesize({
      text: data.text,
      voiceId: data.input.voiceId,
      settings: data.input.settings,
      signal,
    });
  const local = TTS_REGISTRY[row.provider as TtsProviderId].kind === "local";
  const result = local
    ? await withGpuLock(
        deps.redis,
        data.jobId,
        async () => {
          // A loaded language model would leave too little graphics memory (F04-T19).
          const unloaded = await unloadOllamaModels({
            baseUrl: deps.ollamaUrl,
            ...(deps.fetch ? { fetch: deps.fetch } : {}),
          });
          if (unloaded.length)
            deps.logger.info({ unloaded, jobId: data.jobId }, "unloaded Ollama models for TTS");
          return synthesize();
        },
        { signal },
      )
    : await synthesize();
  const saved = await deps.db.voicePreview.upsert({
    where: {
      providerCredentialId_voiceId_settingsKey: {
        providerCredentialId: row.id,
        voiceId: data.input.voiceId,
        settingsKey: data.settingsKey,
      },
    },
    create: {
      workspaceId: data.workspaceId,
      providerCredentialId: row.id,
      voiceId: data.input.voiceId,
      settingsKey: data.settingsKey,
      audio: new Uint8Array(result.wav),
      durationSec: result.durationSec,
    },
    update: { audio: new Uint8Array(result.wav), durationSec: result.durationSec },
    select: { id: true },
  });
  return {
    previewId: saved.id,
    durationSec: result.durationSec,
    voiceId: data.input.voiceId,
    voiceName: data.input.voiceName,
  };
}

/** Jobs on the `tts` queue (ARCHITECTURE.md sections 7.5 and 8.1). */
export const createTtsProcessor =
  (deps: TtsProcessorDeps) => async (job: Job<unknown>, _token?: string, signal?: AbortSignal) => {
    const narration = narrationJobSchema.safeParse(job.data);
    if (narration.success)
      return runNarration(deps, narration.data, signal ?? new AbortController().signal);
    const speech = speechJobSchema.safeParse(job.data);
    if (speech.success) return runSpeech(deps, speech.data, signal ?? new AbortController().signal);
    const parsed = ttsJobDataSchema.parse(job.data);
    if (parsed.kind === "voice_setup")
      return runVoiceSetup(deps, parsed, signal ?? new AbortController().signal);
    const data = parsed;
    const { db } = deps;
    await db.job.update({
      where: { id: data.jobId },
      data: { state: "running", startedAt: new Date(), attempts: { increment: 1 } },
    });
    try {
      const result = await preview(deps, data, signal ?? new AbortController().signal);
      await db.job.update({
        where: { id: data.jobId },
        data: { state: "succeeded", progress: 100, finishedAt: new Date(), result },
      });
      return result;
    } catch (err) {
      const error = describeFailure(err);
      if (error.code === "internal")
        deps.logger.error({ err, jobId: data.jobId }, "tts job crashed");
      await db.job.update({
        where: { id: data.jobId },
        data: { state: "failed", finishedAt: new Date(), error },
      });
      throw new UnrecoverableError(error.message);
    }
  };
