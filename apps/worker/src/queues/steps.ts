import { generateKit } from "./publish";
import { generateRender } from "./render";
import type { Redis } from "ioredis";
import { generateAnimation, type AnimationDeps } from "./animation";
import { generateSound } from "./sound";
import { generateFrames } from "./styleframes";
import { generateScript } from "./script";
import { generateStory } from "./story";
import { generateResearch } from "./research";
import type { Database } from "@animatrix/db";
import { projectBriefSchema, type ProjectBrief, type LlmJobData } from "@animatrix/shared";
import { UnrecoverableError } from "bullmq";
import type { Publish } from "../events";
import { describeFailure, generatePitches, type LlmProcessorDeps } from "./llm";
import { jobProgress, type Progress } from "../progress";

type StepData = Extract<LlmJobData, { kind: "step_run" }>;

export interface StepRunDeps extends LlmProcessorDeps, AnimationDeps {
  /** How often a running step checks whether it was cancelled (tests shorten it). */
  renderRedis?: Redis;
  cancelPollMs?: number;
  publish?: Publish;
}

/** How many pitches step 0 writes unless the creator asks for another number (F08). */
const DEFAULT_PITCHES = 5;

class Cancelled extends Error {}

/** The topic as the model sees it: the brief, the creator's note, and videos to avoid. */
function topicFor(
  brief: { topic: string; hook: string },
  note: string | undefined,
  earlier: string[],
) {
  return [
    brief.topic,
    brief.hook && `A possible first line: ${brief.hook}`,
    note && `The creator's note on the last set of pitches: ${note}`,
    earlier.length && `Don't repeat these earlier videos: ${earlier.join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Runs one pipeline step (ARCHITECTURE.md section 6.3). It claims the job, writes a new
 * artefact version, the usage record and the step's next state in one transaction, and
 * drops the result if the creator cancelled in the meantime.
 */
export async function runStep(deps: StepRunDeps, data: StepData, queueSignal: AbortSignal) {
  const { db } = deps;
  const publish = (state: string) =>
    deps.publish?.(data.workspaceId, {
      type: "step",
      projectId: data.projectId,
      jobId: data.jobId,
      step: data.step,
      state,
    });
  const claimed = await db.job.updateMany({
    where: {
      id: data.jobId,
      state: data.step === "render" ? { in: ["queued", "running"] } : "queued",
    },
    data: { state: "running", startedAt: new Date(), attempts: { increment: 1 } },
  });
  if (!claimed.count) return null;
  await db.step.updateMany({
    where: { id: data.stepId, state: "queued" },
    data: { state: "running", version: { increment: 1 } },
  });
  await publish("running");
  // Cancel marks the job cancelled in the database. Watch for it, so a long run (a coding agent, a render,
  // the audio tools) stops at once instead of working on until it finishes.
  const cancel = new AbortController();
  const signal = AbortSignal.any([queueSignal, cancel.signal]);
  const watch = setInterval(() => {
    void db.job
      .findUnique({ where: { id: data.jobId }, select: { state: true } })
      .then((job) => {
        if (job && job.state !== "running") cancel.abort(new Cancelled());
      })
      .catch(() => undefined);
  }, deps.cancelPollMs ?? 2000);
  const progress = jobProgress(db, data.jobId, (n, phase) =>
    deps.publish?.(data.workspaceId, {
      type: "step",
      projectId: data.projectId,
      jobId: data.jobId,
      step: data.step,
      state: "running",
      progress: n,
      phase,
    }),
  );

  try {
    if (
      data.step !== "pitches" &&
      data.step !== "research" &&
      data.step !== "hooks" &&
      data.step !== "beats" &&
      data.step !== "styleframes" &&
      data.step !== "scenes" &&
      data.step !== "publish" &&
      data.step !== "render" &&
      data.step !== "sound" &&
      data.step !== "script"
    )
      throw new Error(`The ${data.step} step has no runner yet.`);
    const project = await db.project.findUniqueOrThrow({
      where: { id: data.projectId },
      select: { brief: true, title: true },
    });
    const brief = projectBriefSchema.parse(project.brief);
    const result =
      data.step === "publish"
        ? await generateKit(deps, data, brief, signal, progress)
        : data.step === "render"
          ? await generateRender(deps, data, brief, signal, progress)
          : data.step === "sound"
            ? await generateSound(deps, data, brief, signal, progress)
            : data.step === "scenes"
              ? await generateAnimation(deps, data, brief, signal, progress)
              : data.step === "styleframes"
                ? await generateFrames(deps, data, brief, signal, progress)
                : data.step === "script"
                  ? await generateScript(deps, data, brief, signal, progress)
                  : data.step === "hooks" || data.step === "beats"
                    ? await generateStory(deps, data, data.step, brief, signal, progress)
                    : data.step === "research"
                      ? await generateResearch(deps, data, brief, signal, progress)
                      : await writePitches(deps, data, brief, signal, progress);
    progress.stop();
    clearInterval(watch);
    await saveDraft(db, data, result);
    await publish("awaiting_review");
    return "pitches" in result ? result : null;
  } catch (err) {
    progress.stop();
    clearInterval(watch);
    if (err instanceof Cancelled || cancel.signal.aborted) return null;
    const error = describeFailure(
      err,
      data.step === "publish"
        ? "Publishing kit"
        : data.step === "render"
          ? "Render and QC"
          : data.step === "sound"
            ? "Sound"
            : data.step === "scenes"
              ? "Animation"
              : data.step === "styleframes"
                ? "Style frames"
                : data.step === "script"
                  ? "Script"
                  : data.step === "hooks"
                    ? "Hook lab"
                    : data.step === "beats"
                      ? "Beat sheet"
                      : data.step === "research"
                        ? "Research"
                        : "Pitches",
    );
    if (error.code === "internal") deps.logger.error({ err, jobId: data.jobId }, "step crashed");
    await db.$transaction([
      db.job.updateMany({
        where: { id: data.jobId, state: "running" },
        data: { state: "failed", finishedAt: new Date(), error },
      }),
      db.step.updateMany({
        where: { id: data.stepId, state: "running" },
        data: { state: "failed", version: { increment: 1 } },
      }),
    ]);
    await publish("failed");
    throw new UnrecoverableError(error.message);
  }
}

async function saveDraft(
  db: Database,
  data: StepData,
  result:
    | Awaited<ReturnType<typeof generatePitches>>
    | Awaited<ReturnType<typeof generateResearch>>
    | Awaited<ReturnType<typeof generateStory>>
    | Awaited<ReturnType<typeof generateFrames>>
    | Awaited<ReturnType<typeof generateAnimation>>
    | Awaited<ReturnType<typeof generateKit>>
    | Awaited<ReturnType<typeof generateRender>>
    | Awaited<ReturnType<typeof generateSound>>
    | Awaited<ReturnType<typeof generateScript>>,
) {
  await db.$transaction(async (tx) => {
    const step = await tx.step.findUnique({
      where: { id: data.stepId },
      include: { artefacts: true },
    });
    const job = await tx.job.findUnique({ where: { id: data.jobId }, select: { state: true } });
    // Cancelled while the model was writing: keep nothing.
    if (step?.state !== "running" || job?.state !== "running") throw new Cancelled();
    const artefact =
      step.artefacts[0] ??
      (await tx.artefact.create({
        data: {
          stepId: step.id,
          kind: "story" in result ? result.kind : "research" in result ? "research" : "pitches",
        },
      }));
    const last = await tx.artefactVersion.aggregate({
      where: { artefactId: artefact.id },
      _max: { n: true },
    });
    const version = await tx.artefactVersion.create({
      data: {
        artefactId: artefact.id,
        n: (last._max.n ?? 0) + 1,
        parentVersionId: artefact.currentVersionId,
        content:
          "story" in result
            ? result.story
            : "research" in result
              ? result.research
              : { pitches: result.pitches },
        createdBy: "ai",
        modelUsed: result.model,
        promptVersion: result.promptVersion,
        note: data.note ?? null,
      },
    });
    await tx.artefact.update({
      where: { id: artefact.id },
      data: { currentVersionId: version.id },
    });
    if (data.step !== "render")
      await tx.usageRecord.create({
        data: {
          jobId: data.jobId,
          provider: result.provider,
          model: result.model,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          costMicros: BigInt(result.costMicros),
        },
      });
    await tx.job.update({
      where: { id: data.jobId },
      data: {
        state: "succeeded",
        progress: 100,
        finishedAt: new Date(),
        result: {
          versionId: version.id,
          n: version.n,
          provider: result.provider,
          model: result.model,
          costMicros: result.costMicros,
          durationMs: result.durationMs,
          warnings: result.warnings,
          attempts: result.attempts.map((a) => ({ ...a })),
        },
      },
    });
    await tx.step.update({
      where: { id: step.id },
      data: { state: "awaiting_review", version: { increment: 1 }, staleReason: null },
    });
    await tx.project.update({ where: { id: data.projectId }, data: { updatedAt: new Date() } });
  });
}

async function writePitches(
  deps: StepRunDeps,
  data: StepData,
  brief: ProjectBrief,
  signal: AbortSignal,
  progress: Progress,
) {
  const { db } = deps;
  const count = data.count ?? DEFAULT_PITCHES;
  progress.phase(`Writing ${count} pitches`, 5, 95, 60);
  const earlier = (
    await db.project.findMany({
      where: { workspaceId: data.workspaceId, deletedAt: null, id: { not: data.projectId } },
      select: { title: true },
      orderBy: { updatedAt: "desc" },
      take: 30,
    })
  ).map((p) => p.title);
  const result = await generatePitches(
    deps,
    {
      workspaceId: data.workspaceId,
      allowCli: data.allowCli,
      input: {
        topic: topicFor(brief, data.note, earlier),
        format: brief.format,
        genre: brief.genre,
        tone: brief.tone,
        length: brief.length,
        count,
      },
    },
    signal,
  );
  return result;
}
