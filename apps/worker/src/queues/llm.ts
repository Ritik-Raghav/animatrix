import { rewriteSelection } from "./script";
import {
  adapterForCredential,
  costMicros,
  CredentialError,
  FallbackExhausted,
  isAiError,
  isCloudModelAllowed,
  LLM_REGISTRY,
  pitchesPrompt,
  PITCHES_PROMPT_VERSION,
  ProviderUnavailable,
  runWithFallback,
  type ChainLink,
  type CredentialDeps,
} from "@animatrix/ai";
import { SecretError } from "@animatrix/ai/secrets";
import type { Database } from "@animatrix/db";
import {
  llmJobDataSchema,
  type AiStage,
  type Direction,
  type VideoFormat,
  STEPS,
  readStageChain,
  pitchProblems,
  pitchSetSchema,
  type JobError,
  type LlmProviderId,
  type SamplePitchResult,
} from "@animatrix/shared";
import { UnrecoverableError, type Job } from "bullmq";
import type { Logger } from "pino";
import { directionFor } from "../direction";
import { checkInstalledModel, pullModel } from "./local";
import { runStep, type StepRunDeps } from "./steps";
import { runClip } from "./clip";

export interface LlmProcessorDeps extends CredentialDeps {
  db: Database;
  logger: Logger;
  /** Progress write interval for downloads and checks (tests shorten it). */
  tickMs?: number;
}

export class JobFailure extends Error {
  constructor(readonly error: JobError) {
    super(error.message);
  }
}

/** Local models get a tighter output budget; cloud adapters use their own default. */
const LOCAL_MAX_OUTPUT = 3_000;

export async function stageChain(
  deps: LlmProcessorDeps,
  data: { workspaceId: string; allowCli?: true | undefined },
  stage: AiStage,
) {
  const label = STEPS.find((step) => step.kind === stage)!.label;
  const settings = await readStageChain(stage, (key) =>
    deps.db.stageModelSetting.findMany({
      where: { workspaceId: data.workspaceId, stage: key },
      orderBy: { fallbackOrder: "asc" },
      include: { providerCredential: true },
    }),
  );
  if (!settings.length) {
    throw new JobFailure({ code: "no_model", message: `No model is chosen for ${label}.` });
  }
  if (
    !data.allowCli &&
    settings.some(
      (s) => LLM_REGISTRY[s.providerCredential.provider as LlmProviderId]?.kind === "cli",
    )
  ) {
    throw new JobFailure({
      code: "cli",
      message: `The ${label} connection changed. Start again on the host computer.`,
    });
  }
  const chain: ChainLink[] = settings.map((s) => ({
    provider: s.providerCredential.provider as LlmProviderId,
    model: s.model,
    adapter: adapterForCredential(s.providerCredential, deps),
  }));

  return chain;
}

/** Runs the Pitches stage's fallback chain once. Shared by the sample pitch and step 0. */
export async function generatePitches(
  deps: LlmProcessorDeps,
  data: {
    workspaceId: string;
    allowCli?: true | undefined;
    input: {
      topic: string;
      count?: number | undefined;
    } & Direction & { format: VideoFormat };
  },
  signal: AbortSignal,
): Promise<SamplePitchResult> {
  const chain = await stageChain(deps, data, "pitches");
  const { topic, count = 1, ...brief } = data.input;
  const { direction } = await directionFor(deps.db, data.workspaceId, brief, "pitches");
  const prompt = pitchesPrompt({ ...direction, topic, count });
  const started = performance.now();
  const { result, link, attempts } = await runWithFallback(
    chain,
    (l) =>
      l.adapter.generateStructured(
        {
          model: l.model,
          ...prompt,
          ...(LLM_REGISTRY[l.provider].kind === "local"
            ? { maxOutputTokens: LOCAL_MAX_OUTPUT }
            : {}),
        },
        pitchSetSchema,
        signal,
      ),
    signal,
  );
  // A server-side fallback can answer with another model; price it as that model when listed.
  const priced = isCloudModelAllowed(link.provider, result.model) ? result.model : link.model;
  return {
    pitches: result.data.pitches,
    provider: link.provider,
    model: result.model,
    requestedModel: link.model,
    attempts,
    usage: result.usage,
    costMicros: costMicros(link.provider, priced, result.usage),
    durationMs: Math.round(performance.now() - started),
    repaired: result.repaired,
    promptVersion: PITCHES_PROMPT_VERSION,
    warnings: pitchProblems(result.data, count, brief),
  };
}

/** What the creator sees when a job fails: never a stack trace, always something to do. */
export function describeFailure(err: unknown, label = "Pitches"): JobError {
  if (err instanceof JobFailure) return err.error;
  if (err instanceof FallbackExhausted) {
    const last = err.last;
    return {
      code: "all_failed",
      message:
        err.attempts.length === 1
          ? `The model for ${label} failed: ${err.attempts[0]!.error}`
          : `All ${err.attempts.length} models for ${label} failed.`,
      ...(last instanceof ProviderUnavailable && last.hint ? { hint: last.hint } : {}),
      attempts: err.attempts,
    };
  }
  if (err instanceof CredentialError) return { code: err.reason, message: err.message };
  if (err instanceof SecretError)
    return { code: "secret", message: `${err.message} Add the key again.` };
  if (isAiError(err)) {
    return {
      code: err.code,
      message:
        err.code === "auth" && !(err.provider && LLM_REGISTRY[err.provider].kind === "cli")
          ? "The provider rejected the API key. Check it on the AI providers page."
          : err.message,
      ...(err instanceof ProviderUnavailable && err.hint ? { hint: err.hint } : {}),
    };
  }
  return { code: "internal", message: "Something went wrong while drafting. It has been logged." };
}

/** Jobs on the `llm` queue (ARCHITECTURE.md section 7.4). */
export const createLlmProcessor =
  (deps: StepRunDeps) =>
  async (
    job: Job<unknown>,
    _token?: string,
    signal?: AbortSignal,
  ): Promise<SamplePitchResult | null> => {
    const data = llmJobDataSchema.parse(job.data);
    if (data.kind === "step_run")
      return runStep(deps, data, signal ?? new AbortController().signal);
    if (data.kind === "clip_generate" || data.kind === "clip_render")
      return runClip(deps, data, signal ?? new AbortController().signal);
    if (data.kind === "pull_model" || data.kind === "check_model") {
      try {
        await (data.kind === "pull_model"
          ? pullModel(deps, data)
          : checkInstalledModel(deps, data));
        return null;
      } catch (err) {
        throw new UnrecoverableError(err instanceof Error ? err.message : "The job failed.");
      }
    }
    const { db } = deps;
    await db.job.update({
      where: { id: data.jobId },
      data: { state: "running", startedAt: new Date(), attempts: { increment: 1 } },
    });
    try {
      const result =
        data.kind === "script_rewrite"
          ? await rewriteSelection(deps, data, signal ?? new AbortController().signal)
          : await generatePitches(deps, data, signal ?? new AbortController().signal);
      await db.$transaction([
        db.usageRecord.create({
          data: {
            jobId: data.jobId,
            provider: result.provider,
            model: result.model,
            inputTokens: result.usage.inputTokens,
            outputTokens: result.usage.outputTokens,
            costMicros: BigInt(result.costMicros),
          },
        }),
        db.job.update({
          where: { id: data.jobId },
          data: { state: "succeeded", progress: 100, finishedAt: new Date(), result },
        }),
      ]);
      await job.updateProgress(100);
      return "pitches" in result ? result : null;
    } catch (err) {
      const error = describeFailure(err, data.kind === "script_rewrite" ? "Script" : "Pitches");
      if (error.code === "internal")
        deps.logger.error({ err, jobId: data.jobId }, "llm job crashed");
      await db.job.update({
        where: { id: data.jobId },
        data: { state: "failed", finishedAt: new Date(), error },
      });
      // The fallback chain already retried; BullMQ shouldn't run it again.
      throw new UnrecoverableError(error.message);
    }
  };
