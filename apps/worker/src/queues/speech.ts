import { speechContentSchema, type SpeechJob } from "@animatrix/shared";
import { LocalStorage } from "@animatrix/shared/storage";
import { UnrecoverableError } from "bullmq";
import { GpuBusy, withGpuLock } from "../gpu-lock";
import { ToolError } from "../runners/python";
import { produce, type NarrationSource } from "./narration";
import type { TtsProcessorDeps } from "./tts";

/**
 * Text voiced on its own (the Text to speech page), with step 3's takes, checks and master.
 * The narration lands on the speech; a cancel or a deleted speech keeps nothing.
 */
export async function runSpeech(deps: TtsProcessorDeps, data: SpeechJob, signal: AbortSignal) {
  const { db } = deps;
  const { jobId, speechId } = data;
  const publish = (state: string, progress?: number, phase?: string) =>
    deps.publish?.(data.workspaceId, {
      type: "speech",
      speechId,
      jobId,
      state,
      ...(progress === undefined ? {} : { progress }),
      ...(phase ? { phase } : {}),
    });
  const claimed = await db.job.updateMany({
    where: { id: jobId, state: "queued" },
    data: { state: "running", startedAt: new Date(), attempts: { increment: 1 } },
  });
  if (!claimed.count) return;
  await publish("running");
  const cancel = new AbortController();
  const stop = AbortSignal.any([cancel.signal, signal]);
  const poll = setInterval(() => {
    void db.job
      .findUnique({ where: { id: jobId }, select: { state: true } })
      .then((j) => {
        if (j?.state !== "running") cancel.abort();
      })
      .catch(() => undefined);
  }, 2000);
  let last = -1,
    lastPhase: string | undefined;
  async function progress(n: number, phase?: string) {
    if (last > n || (last === n && phase === lastPhase)) return;
    last = n;
    lastPhase = phase ?? lastPhase;
    const updated = await db.job.updateMany({
      where: { id: jobId, state: "running" },
      data: { progress: n, ...(phase ? { phase: phase.slice(0, 160) } : {}) },
    });
    if (!updated.count) cancel.abort();
    stop.throwIfAborted();
    await publish("running", n, lastPhase);
  }
  try {
    const row = await db.speech.findFirst({
      where: { id: speechId, workspaceId: data.workspaceId, deletedAt: null },
    });
    if (!row) throw new Error("This speech was deleted.");
    const content = speechContentSchema.parse(row.content);
    const source: NarrationSource = {
      root: `speech/${speechId}/`,
      scriptId: content.textId,
      lines: content.lines.map((l) => ({ ...l, section: "speech" })),
      format: content.pace,
      old: data.request.mode === "redo" ? (content.narration ?? undefined) : undefined,
    };
    if (data.request.mode === "redo" && !source.old) throw new Error("Nothing to redo yet.");
    await progress(0, "Waiting for the graphics card");
    const audio = await withGpuLock(
      deps.redis,
      jobId,
      () => produce(deps, data, source, stop, progress),
      { signal: stop },
    );
    await db.$transaction(async (tx) => {
      const saved = await tx.job.updateMany({
        where: { id: jobId, state: "running" },
        data: {
          state: "succeeded",
          progress: 100,
          finishedAt: new Date(),
          result: { duration: audio.duration },
        },
      });
      if (!saved.count) return;
      // The text may have been edited while the voice worked: keep this audio only if it still matches.
      const now = await tx.speech.findUniqueOrThrow({ where: { id: speechId } });
      const latest = speechContentSchema.parse(now.content);
      if (latest.textId === content.textId)
        await tx.speech.update({
          where: { id: speechId },
          data: { content: { ...latest, narration: audio } },
        });
    });
    await publish("succeeded");
  } catch (err) {
    if (cancel.signal.aborted) return;
    deps.logger.error({ err, jobId }, "speech failed");
    const error = {
      code: "voice",
      message:
        err instanceof GpuBusy
          ? err.message
          : err instanceof ToolError && err.message.includes("GPU busy")
            ? "Free GPU memory and start the on-demand TTS preview server."
            : err instanceof ToolError
              ? "Voice checks failed. Check the worker’s Python environment, speech models and FFmpeg."
              : err instanceof Error && /deleted|Nothing to redo/.test(err.message)
                ? err.message
                : "Text to speech failed. Check the saved voice and provider, then try again.",
    };
    await db.job.updateMany({
      where: { id: jobId, state: "running" },
      data: { state: "failed", finishedAt: new Date(), error },
    });
    await publish("failed");
    throw new UnrecoverableError(error.message);
  } finally {
    clearInterval(poll);
    // Deleted while this job ran: remove whatever it wrote after the API cleared the folder.
    if (deps.pipeline && (await db.speech.count({ where: { id: speechId } }).catch(() => 1)) === 0)
      await new LocalStorage(deps.pipeline.dataDir).deleteFolder(`speech/${speechId}`).catch(() => 0); // prettier-ignore
  }
}
