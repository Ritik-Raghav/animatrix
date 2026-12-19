import { randomUUID } from "node:crypto";
import { unloadOllamaModels } from "@animatrix/ai";
import { LocalStorage } from "@animatrix/shared/storage";
import {
  narrationSchema,
  projectBriefSchema,
  paragraphs,
  scriptContentSchema,
  type Narration,
  type NarrationJob,
  type TakeQc,
  type Track,
} from "@animatrix/shared";
import { applyPronunciations, ttsAdapterForCredential } from "@animatrix/tts";
import { UnrecoverableError } from "bullmq";
import { runTool, ToolError } from "../runners/python";
import { withGpuLock } from "../gpu-lock";
import type { TtsProcessorDeps } from "./tts";

/** What video-studio's voice batch is doing, in words, from its stage and count. */
export function batchPhase(stage: string, count: string | undefined, total: number) {
  const n = Number(count);
  const of = Number.isFinite(n) && n > 0 ? `, ${Math.min(n, total)} of ${total}` : "";
  switch (stage) {
    case "generating":
      return `Generating takes${of}`;
    case "transcribing":
      return `Transcribing each take to check the words${of}`;
    case "checking":
      return `Checking pace, drawl and effort${of}`;
    case "retrying":
      return "Redoing the takes that failed the checks";
    case "indexing":
      return "Mastering and aligning every word";
    case "ready":
      return "Finishing";
    default:
      return "Generating and checking takes";
  }
}

export function register(takes: TakeQc[]) {
  const median = (values: number[]) => {
    const sorted = values.sort((a, b) => a - b);
    return (
      (sorted[Math.floor(sorted.length / 2)]! + sorted[Math.floor((sorted.length - 1) / 2)]!) / 2
    );
  };
  const voiced = takes.filter((t) => t.effort.f0Hz > 0);
  if (!voiced.length) throw new Error("No voiced takes");
  return {
    f0Hz: median(voiced.map((t) => t.effort.f0Hz)),
    levelDb: median(voiced.map((t) => t.effort.levelDb)),
    tiltDb: median(voiced.map((t) => t.effort.tiltDb)),
  };
}
/** What a narration is made from: the lines to voice, where its files go, and the last build. */
export interface NarrationSource {
  /** Storage folder, ending in "/": takes, recordings and builds go under it. */
  root: string;
  /** The script version (or standalone text) the lines come from. */
  scriptId: string;
  lines: { id: string; text: string; section: string }[];
  format: "explainer" | "short";
  /** The narration a redo or a pick starts from. */
  old?: Narration | undefined;
}

/** A project's locked script and its current narration (step 3). */
export async function projectSource(
  deps: TtsProcessorDeps,
  job: NarrationJob,
): Promise<NarrationSource> {
  const steps = await deps.db.step.findMany({
    where: {
      projectId: job.projectId,
      project: { workspaceId: job.workspaceId },
      kind: { in: ["script", "voice"] },
    },
    include: {
      project: { select: { brief: true } },
      artefacts: { include: { currentVersion: true } },
    },
  });
  const script = steps.find((s) => s.kind === "script" && s.state === "locked")?.artefacts[0]
    ?.currentVersion;
  if (!script) throw new Error("Missing locked script");
  const old =
    job.request.mode === "generate" || job.request.mode === "recording"
      ? undefined
      : narrationSchema.parse(
          steps.find((s) => s.id === job.stepId)?.artefacts[0]?.currentVersion?.content,
        );
  return {
    root: "voice/" + job.projectId + "/",
    scriptId: script.id,
    lines: scriptContentSchema.parse(script.content).lines,
    format: projectBriefSchema.safeParse(steps[0]?.project.brief).data?.format ?? "explainer",
    old,
  };
}

export async function produce(
  deps: TtsProcessorDeps,
  job: Pick<NarrationJob, "request" | "voice" | "pronunciations" | "jobId" | "workspaceId">,
  source: NarrationSource,
  signal: AbortSignal,
  progress: (n: number, phase?: string) => Promise<void>,
): Promise<Narration> {
  const { request, voice, pronunciations } = job;
  if (!deps.pipeline) throw new Error("Missing Python config");
  const store = new LocalStorage(deps.pipeline.dataDir);
  const options = { ...deps.pipeline, signal, timeoutMs: 6 * 60 * 60_000 };
  const tool = deps.tool ?? runTool;
  const { root, lines, old, format } = source;
  const script = { id: source.scriptId };
  const path = (id: string) => store.path(root + "takes/" + id + ".wav");
  if (old && old.scriptId !== script.id) throw new Error("The script changed");
  const tracks: Track[] = old
    ? structuredClone(old.tracks)
    : paragraphs(lines).map((group) => ({
        lineIds: group.map((l) => l.id),
        selected: "",
        takes: [],
        replacement: false,
      }));
  const line = (id: string) => lines.find((l) => l.id === id)!;
  let ref = old?.ref;
  if (request.mode === "recording") {
    const takes = lines.map((l) => {
      const id = randomUUID();
      return { id, path: path(id), text: l.text };
    });
    const qc = await tool(
      "voice_qc",
      {
        recordings: request.recordingIds.map((id) =>
          store.path(root + "recordings/" + script.id + "/" + id),
        ),
        takes,
        device: "auto",
        hardWords: [],
        targetWps: format === "short" ? 3 : 2.6,
      },
      {
        ...options,
        onProgress: ({ pct }) => {
          void progress(Math.round(pct * 0.87), "Cleaning and cutting your recording").catch(
            () => undefined,
          );
        },
      },
    );
    ref = register(qc.takes);
    const ranked = await tool(
      "voice_rank",
      { takes: qc.takes, voiceRef: ref, hardWords: [] },
      options,
    );
    tracks.length = 0;
    for (const [i, take] of takes.entries()) {
      const result = qc.takes.find((q) => q.id === take.id)!;
      const score = ranked.takes.find((q) => q.id === take.id)!;
      result.effort.issues = score.effortIssues;
      tracks.push({
        lineIds: [lines[i]!.id],
        selected: take.id,
        replacement: false,
        takes: [{ ...result, seed: 0, pass: score.pass && !result.health.issues.length }],
      });
    }
  } else if (request.mode === "pick") {
    const track = tracks.find((t) => t.takes.some((x) => x.id === request.takeId))!;
    track.selected = request.takeId;
  } else {
    if (voice.provider === "recording") throw new Error("Expected a TTS provider");
    const row = await deps.db.providerCredential.findFirstOrThrow({
      where: {
        id: voice.providerId,
        workspaceId: job.workspaceId,
        kind: "tts",
        provider: voice.provider,
      },
    });
    const adapter = ttsAdapterForCredential(row, deps);
    let todo = tracks.slice();
    if (request.mode === "redo") {
      let track = tracks.find((t) => t.lineIds.length === 1 && t.lineIds[0] === request.lineId);
      if (!track) {
        track = { lineIds: [request.lineId], replacement: true, selected: "", takes: [] };
        tracks.push(track);
      }
      todo = [track];
    }
    const hardWords = pronunciations.flatMap((p) => [
      p.word.toLowerCase(),
      ...p.spoken
        .toLowerCase()
        .replaceAll("’", "'")
        .split(/[\s–—/-]+/)
        .map((w) => w.replace(/[^a-z']/g, "").replace(/^'+|'+$/g, ""))
        .filter(Boolean),
    ]);
    if (voice.provider === "qwenLocal")
      await unloadOllamaModels({
        baseUrl: deps.ollamaUrl,
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
      });
    if (voice.provider === "qwenLocal" && deps.pipeline.voice2) {
      // The first take waits for the model to load: say so rather than sit on the last message.
      await progress(1, "Loading the voice model");
      const result = await tool(
        "video_studio",
        {
          outDir: store.path(root + job.jobId),
          format,
          speaker: voice.voiceId,
          style: voice.settings.style,
          takeCount: request.takes,
          redo: request.mode === "redo",
          hardWords,
          previousTakes: todo[0]?.takes.length ?? 0,
          ...(ref ? { ref } : {}),
          respell: Object.fromEntries(pronunciations.map((p) => [p.word, p.spoken])),
          groups: todo.map((t) => ({
            number: tracks.indexOf(t) + 1,
            lines: t.lineIds.map((id) => line(id)),
          })),
        },
        {
          ...options,
          onProgress: ({ pct, stage, msg }) => {
            void progress(
              Math.min(request.mode === "redo" ? 91 : 99, pct),
              batchPhase(stage, msg, todo.length * request.takes),
            ).catch(() => undefined);
          },
        },
      );
      for (const [i, t] of todo.entries()) {
        const next = result.tracks[i];
        if (
          !next ||
          next.lineIds.join() !== t.lineIds.join() ||
          !next.takes.some((take) => take.id === next.selected)
        )
          throw new Error("Voice plan and take IDs do not match");
        t.selected = next.selected;
        t.takes.push(...next.takes);
      }
      ref ??= result.ref;
      if (request.mode === "generate") {
        if (!result.master) throw new Error("Missing video-studio master");
        return narrationSchema.parse({
          scriptId: script.id,
          voice,
          pronunciations,
          buildId: job.jobId,
          tracks,
          ref,
          ...result.master,
        });
      }
      todo = [];
    }
    if (todo.length) await progress(1, "Loading the voice and generating the first take");
    for (let round = 0; round < 3 && todo.length; round++) {
      const pending = [];
      const count = round ? 3 : request.takes;
      const start = [1, 60, 76][round]!,
        span = round ? 15 : 58;
      for (const t of todo) {
        const parts = t.lineIds.map((id) => ({ id, text: line(id).text }));
        const text = parts.map((l) => l.text).join(" ");
        for (let i = 1; i <= count; i++) {
          signal.throwIfAborted();
          const id = randomUUID();
          const seed =
            (voice.settings.seed + 101 * (tracks.indexOf(t) + 1) + 7919 * (t.takes.length + i)) %
            2147483648;
          const result = await adapter.synthesize({
            text: applyPronunciations(text, pronunciations),
            voiceId: voice.voiceId,
            settings: { ...voice.settings, seed },
            signal,
          });
          const file = await store.put(root + "takes/" + id + ".wav", result.wav);
          pending.push({ id, path: file, text, lines: parts, seed, t });
          await progress(
            Math.round(start + (span * 0.65 * pending.length) / (count * todo.length)),
            `Generating takes, ${pending.length} of ${count * todo.length}`,
          );
        }
      }
      const qc = await tool(
        "voice_qc",
        {
          takes: pending.map(({ id, path, text, lines }) => ({ id, path, text, lines })),
          hardWords,
          targetWps: format === "short" ? 3 : 2.6,
          device: "cpu",
        },
        {
          ...options,
          onProgress: ({ pct }) => {
            void progress(
              Math.round(start + span * (0.65 + pct * 0.003)),
              "Checking takes for accuracy, pace and drawl",
            ).catch(() => undefined);
          },
        },
      );
      for (const q of qc.takes) {
        const source = pending.find((p) => p.id === q.id)!;
        source.t.takes.push({ ...q, seed: source.seed });
      }
      ref ??= register(qc.takes);
      const retry: Track[] = [];
      for (const t of todo) {
        const result = await tool(
          "voice_rank",
          { takes: t.takes, voiceRef: ref, hardWords },
          options,
        );
        for (const take of t.takes) {
          const scored = result.takes.find((x) => x.id === take.id)!;
          take.pass = scored.pass && !take.health.issues.length;
          take.effort.issues = scored.effortIssues;
          take.lineIssues = scored.lineIssues;
        }
        const best = result.ranked.find((id) =>
          t.takes.some((take) => take.id === id && take.pass),
        );
        if (!best) retry.push(t);
        t.selected = best ?? result.leastBad ?? result.ranked[0]!;
      }
      todo = retry;
      await progress(start + span);
    }
  }
  if (!ref) throw new Error("Missing voice profile");
  await progress(92, "Mastering and building the narration");
  const buildId = job.jobId;
  const built = await tool(
    "voice_build",
    {
      voice: { ref },
      targetLufs: -19,
      preserveGaps: request.mode === "recording" && request.recordingIds.length === 1,
      outDir: store.path(root + buildId),
      paragraphs: tracks
        .filter((t) => !t.replacement)
        .map((t) => ({
          id: t.lineIds[0]!,
          take: path(t.selected),
          lines: t.lineIds.map((id) => {
            const { text, section } = line(id);
            const replacement = tracks.find((r) => r.replacement && r.lineIds[0] === id);
            const previous = old?.lines.find((l) => l.id === id);
            const prior =
              old?.tracks.find((r) => r.replacement && r.lineIds[0] === id) ??
              old?.tracks.find((r) => r.lineIds.includes(id));
            const same = old && previous && prior?.selected === (replacement ?? t).selected;
            return {
              id,
              text,
              section,
              ...(replacement ? { replacement: path(replacement.selected) } : {}),
              ...(same
                ? {
                    reuse: {
                      file: store.path(root + old.buildId + "/lines/" + id + ".wav"),
                      warnings: previous.warnings,
                      words: previous.words,
                    },
                  }
                : {}),
            };
          }),
        })),
    },
    options,
  );
  return narrationSchema.parse({
    scriptId: script.id,
    voice,
    pronunciations,
    buildId,
    tracks,
    ref,
    duration: built.duration,
    peaks: built.peaks,
    lines: built.lines,
  });
}

export async function runNarration(
  deps: TtsProcessorDeps,
  data: NarrationJob,
  signal: AbortSignal,
) {
  const { db } = deps;
  const { stepId, projectId, jobId } = data;
  const publish = (state: string, progress?: number, phase?: string) =>
    deps.publish?.(data.workspaceId, {
      type: "step",
      jobId,
      step: "voice",
      projectId,
      state,
      ...(progress === undefined ? {} : { progress }),
      ...(phase ? { phase } : {}),
    });
  const claimed = await db.$transaction(async (tx) => {
    const claim = await tx.job.updateMany({
      where: { id: jobId, state: "queued" },
      data: { state: "running", startedAt: new Date(), attempts: { increment: 1 } },
    });
    if (!claim.count) return false;
    await tx.step.update({
      where: { id: stepId, state: "queued" },
      data: { state: "running", version: { increment: 1 } },
    });
    return true;
  });
  if (!claimed) return;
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
    await progress(0, "Waiting for the graphics card");
    const audio = await withGpuLock(
      deps.redis,
      jobId,
      async () => produce(deps, data, await projectSource(deps, data), stop, progress),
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
      const step = await tx.step.update({
        where: { id: stepId, state: "running" },
        data: { state: "awaiting_review", version: { increment: 1 }, staleReason: null },
        include: { artefacts: true },
      });
      const art =
        step.artefacts[0] ?? (await tx.artefact.create({ data: { stepId, kind: "voice" } }));
      const lastVersion = await tx.artefactVersion.aggregate({
        where: { artefactId: art.id },
        _max: { n: true },
      });
      const version = await tx.artefactVersion.create({
        data: {
          artefactId: art.id,
          n: (lastVersion._max.n ?? 0) + 1,
          parentVersionId: art.currentVersionId,
          createdBy:
            data.request.mode === "pick" || data.request.mode === "recording" ? "user" : "ai",
          modelUsed: data.voice.voiceName,
          content: audio,
        },
      });
      await tx.artefact.update({ where: { id: art.id }, data: { currentVersionId: version.id } });
      await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
    });
    await publish("awaiting_review");
  } catch (err) {
    if (cancel.signal.aborted) return;
    deps.logger.error({ err, jobId }, "narration failed");
    const error = {
      code: "voice",
      message:
        data.request.mode === "recording"
          ? "Could not align the recording. Check that the voice is clear and follows the locked script, then try again."
          : err instanceof ToolError && err.message.includes("GPU busy")
            ? "Free GPU memory and start the on-demand TTS preview server."
            : err instanceof ToolError
              ? "Voice checks failed. Check the worker’s Python environment, speech models and FFmpeg."
              : "Narration failed. Check the saved voice and provider, then try again.",
    };
    await db.$transaction(async (tx) => {
      const failed = await tx.job.updateMany({
        where: { id: jobId, state: "running" },
        data: { state: "failed", finishedAt: new Date(), error },
      });
      if (failed.count)
        await tx.step.updateMany({
          where: { id: stepId, state: "running" },
          data: { state: "failed", version: { increment: 1 } },
        });
    });
    await publish("failed");
    throw new UnrecoverableError(error.message);
  } finally {
    clearInterval(poll);
  }
}
