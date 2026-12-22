import {
  artPrompt,
  asData,
  costMicros,
  runWithFallback,
  shotsPrompt,
  STYLEFRAMES_PROMPT_VERSION,
} from "@animatrix/ai";
import {
  boardBatchSchema,
  modelBookSchema,
  projectPalette,
  scriptContentSchema,
  styleFramesSchema,
  stylePlan,
  timelineSchema,
  type LlmJobData,
  type ProjectBrief,
  type StyleFrames,
} from "@animatrix/shared";
import type { z } from "zod";
import { stageChain, type LlmProcessorDeps, JobFailure } from "./llm";
import { directionFor } from "../direction";
import { noProgress, type Progress } from "../progress";

export async function generateFrames(
  deps: LlmProcessorDeps,
  data: Extract<LlmJobData, { kind: "step_run" }>,
  brief: ProjectBrief,
  signal: AbortSignal,
  progress: Progress = noProgress,
) {
  const vertical = brief.format === "short";
  const { direction } = await directionFor(deps.db, data.workspaceId, brief, "styleframes");
  const project = await deps.db.project.findFirstOrThrow({
    where: { id: data.projectId, workspaceId: data.workspaceId },
    select: {
      title: true,
      brandSnapshot: true,
      workspace: { select: { brandKit: true } },
      steps: {
        where: { kind: { in: ["timeline", "script", "styleframes"] } },
        include: { artefacts: { include: { currentVersion: true } } },
      },
    },
  });
  const version = (kind: string) =>
    project.steps.find((s) => s.kind === kind)?.artefacts[0]?.currentVersion;
  const timing = version("timeline");
  if (!timing || !project.steps.some((s) => s.kind === "timeline" && s.state === "approved"))
    throw new JobFailure({ code: "timing", message: "Save timing before creating style frames." });
  const timeline = timelineSchema.parse(timing.content);
  const script = scriptContentSchema.parse(version("script")?.content);
  const plan = stylePlan(timeline);
  const prior = styleFramesSchema.safeParse(version("styleframes")?.content).data;
  const revise =
    data.note && prior?.timingId === timing.id && prior.boards.some((b) => b.review === "changes")
      ? prior
      : undefined;
  const colours =
    prior?.colours ?? projectPalette(project.brandSnapshot ?? project.workspace.brandKit);
  const started = performance.now(),
    chain = await stageChain(deps, data, "styleframes");
  const usage = { inputTokens: 0, outputTokens: 0 },
    attempts: Awaited<ReturnType<typeof runWithFallback>>["attempts"] = [];
  let model = "",
    provider = chain[0]!.provider,
    cost = 0;
  async function ask<T>(system: string, material: unknown, schema: z.ZodType<T>) {
    signal.throwIfAborted();
    const response = await runWithFallback(
      chain,
      (l) =>
        l.adapter.generateStructured(
          {
            model: l.model,
            system,
            maxOutputTokens: 12000,
            messages: [{ role: "user", content: asData("material", JSON.stringify(material)) }],
          },
          schema,
          signal,
        ),
      signal,
    );
    const { result, link } = response;
    model = result.model;
    provider = link.provider;
    attempts.push(...response.attempts);
    usage.inputTokens += result.usage.inputTokens;
    usage.outputTokens += result.usage.outputTokens;
    cost += costMicros(provider, link.model, result.usage);
    return result.data;
  }
  if (!revise) progress.phase("Drawing the model sheet", 5, 35, 120);
  const book =
    revise ??
    (await ask(
      artPrompt(direction),
      {
        title: project.title,
        colours,
        lines: script.lines.map(({ text, visual }) => ({ text, visual })),
        note: data.note,
      },
      modelBookSchema,
    ));
  const boards: StyleFrames["boards"] = revise ? structuredClone(revise.boards) : [];
  const shots = plan
    .map((p, i) => {
      const line = script.lines.find((l) => l.id === p.lineId);
      return {
        i,
        visual: line?.visual,
        text: line?.text,
        at: p.start,
        duration: (plan[i + 1]?.start ?? timeline.total) - p.start,
        cue: p.cue,
        change: revise?.boards[i]?.comment,
        previous: revise?.boards[i],
      };
    })
    .filter((s) => !revise || s.previous?.review === "changes");
  for (let offset = 0; offset < shots.length; offset += 24) {
    const batch = shots.slice(offset, offset + 24);
    const share = 60 / Math.max(1, Math.ceil(shots.length / 24));
    const at = 35 + (offset / 24) * share;
    progress.phase(
      `Staging boards ${offset + 1}–${offset + batch.length} of ${shots.length}`,
      at,
      at + share,
      90,
    );
    const material = {
      format: vertical ? "9:16" : "16:9",
      direction: book.direction,
      models: book.models.map((m, index) => ({ index, name: m.name })),
      shots: batch,
    };
    const result = await ask(shotsPrompt(direction), material, boardBatchSchema);
    if (
      result.boards.length !== batch.length ||
      result.boards.some((b) => b.objects.some((o) => o.model >= book.models.length))
    )
      throw new JobFailure({
        code: "boards",
        message:
          "The returned boards did not match the shot list or model sheet. Try generating again.",
      });
    batch.forEach(({ i }, j) => {
      const { start, lineId, keyframe } = plan[i]!;
      boards[i] = { ...result.boards[j]!, start, lineId, keyframe, comment: "", review: "pending" };
    });
  }
  const story = styleFramesSchema.parse({
    timingId: timing.id,
    look: revise?.look ?? "mixed",
    direction: book.direction,
    models: book.models,
    colours,
    boards,
  });
  return {
    kind: "styleframes" as const,
    story,
    usage,
    attempts,
    provider,
    model,
    costMicros: cost,
    durationMs: Math.round(performance.now() - started),
    warnings: [],
    promptVersion: STYLEFRAMES_PROMPT_VERSION,
  };
}
