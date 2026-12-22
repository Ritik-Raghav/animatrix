import {
  asData,
  costMicros,
  coverBackdrop,
  publishPrompt,
  PUBLISH_PROMPT_VERSION,
  runWithFallback,
} from "@animatrix/ai";
import {
  isAboutAi,
  publishingDraftSchema,
  publishingSchema,
  timelineSchema,
  type ProjectBrief,
  type LlmJobData,
} from "@animatrix/shared";
import { stageChain, type LlmProcessorDeps } from "./llm";
import { directionFor } from "../direction";
import type { Progress } from "../progress";

export async function generateKit(
  deps: LlmProcessorDeps,
  data: Extract<LlmJobData, { kind: "step_run" }>,
  brief: ProjectBrief,
  signal: AbortSignal,
  progress: Progress,
) {
  const started = performance.now();
  const steps = await deps.db.step.findMany({
    where: {
      projectId: data.projectId,
      state: "approved",
      kind: { in: ["render", "timeline", "beats"] },
    },
    include: { artefacts: { include: { currentVersion: true } } },
  });
  const version = (kind: string) =>
    steps.find((s) => s.kind === kind)?.artefacts[0]?.currentVersion;
  const render = version("render");
  if (!render) throw Error("Approve the master first.");
  const timing = timelineSchema.parse(version("timeline")?.content);
  const { direction, channel, settings } = await directionFor(
    deps.db,
    data.workspaceId,
    brief,
    "publish",
  );
  const aboutAi = isAboutAi(`${brief.topic} ${brief.hook}`);
  const chain = await stageChain(deps, data, "publish");
  progress.phase("Writing titles, chapters and three illustrations", 5, 96, 125);
  const system = publishPrompt(direction, settings.spellingVariant, aboutAi);
  const content = asData(
    "material",
    JSON.stringify({
      brief,
      beats: version("beats")?.content,
      lines: timing.lines.map((l, i) => [i + 1, l.start, l.text]),
      duration: timing.total,
      note: data.note,
    }),
  );
  const { result, link, attempts } = await runWithFallback(
    chain,
    (l) =>
      l.adapter.generateStructured(
        { model: l.model, system, messages: [{ role: "user", content }] },
        publishingDraftSchema,
        signal,
      ),
    signal,
  );
  const story = publishingSchema.parse({
    ...result.data,
    renderId: render.id,
    titleIndex: 0,
    thumbnailIndex: 0,
    idea: "",
    subscribe: channel.subscribeLine,
    backdrop: coverBackdrop(direction).backdrop,
    aboutAi,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  return {
    story,
    kind: "publish_kit" as const,
    model: result.model,
    provider: link.provider,
    usage: result.usage,
    costMicros: costMicros(link.provider, link.model, result.usage),
    promptVersion: PUBLISH_PROMPT_VERSION,
    durationMs: Math.round(performance.now() - started),
    attempts,
    warnings: [],
  };
}
