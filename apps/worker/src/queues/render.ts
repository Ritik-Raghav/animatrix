import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { audit, bundleWorkspace, prepareWorkspace, renderMaster } from "@animatrix/renderer";
import { LocalStorage } from "@animatrix/shared/storage";
import {
  animationBatches,
  animationSchema,
  videoClock,
  soundSchema,
  renderSchema,
  researchContentSchema,
  studioProfile,
  timelineSchema,
  type LlmJobData,
  type ProjectBrief,
  type RenderCheck,
} from "@animatrix/shared";
import { runTool } from "../runners/python";
import { withGpuLock } from "../gpu-lock";
import type { Progress } from "../progress";
import { JobFailure } from "./llm";
import type { StepRunDeps } from "./steps";

type Data = Extract<LlmJobData, { kind: "step_run" }>;
function fail(message: string): never {
  throw new JobFailure({ code: "render", message });
}

export function numbersCheck(
  labels: { text: string; frame: number }[],
  claims: string[],
): RenderCheck {
  const numbers = (s: string) =>
    s.replace(/(?<=\d),(?=\d{3}\b)/g, "").match(/[-−]?\d+(?:\.\d+)?%?/g) ?? [];
  const known = new Set(claims.flatMap(numbers));
  const missing = labels.filter((l) => numbers(l.text).some((n) => !known.has(n)));
  const found = labels.some((l) => numbers(l.text).length);
  return {
    name: "On-screen numbers",
    status: missing.length || !found ? "warn" : "pass",
    frame: missing[0]?.frame ?? null,
    detail: missing.length
      ? "Check against the research: " +
        missing
          .slice(0, 6)
          .map((l) => l.text)
          .join(" · ")
      : found
        ? "Sampled values appear in verified facts. Check units and meaning."
        : "No numeric SVG labels sampled. Review any drawn readouts.",
  };
}
async function fingerprint(dir: string, identity: string) {
  const hash = createHash("sha256").update(identity);
  for (const sub of ["src", "kit", "public"]) {
    const base = join(dir, sub);
    for (const path of (await readdir(base, { recursive: true, withFileTypes: true })).sort(
      (a, b) => join(a.parentPath, a.name).localeCompare(join(b.parentPath, b.name)),
    )) {
      if (!path.isFile()) continue;
      const file = join(path.parentPath, path.name);
      hash.update(file.slice(dir.length)).update(
        createHash("sha256")
          .update(await readFile(file))
          .digest(),
      );
    }
  }
  return hash.digest("hex");
}

export async function generateRender(
  deps: StepRunDeps,
  data: Data,
  brief: ProjectBrief,
  signal: AbortSignal,
  progress: Progress,
) {
  const files = deps.files;
  if (!files?.python || !files.pipelineDir || !deps.renderRedis)
    fail("Start a render worker with the local Python tools.");
  const tools = { python: files.python, dir: files.pipelineDir };
  const started = performance.now();
  const store = new LocalStorage(files.dataDir);
  const project = await deps.db.project.findFirstOrThrow({
    where: { id: data.projectId, workspaceId: data.workspaceId },
    include: { steps: { include: { artefacts: { include: { currentVersion: true } } } } },
  });
  const step = (kind: string) => project.steps.find((s) => s.kind === kind);
  const version = (kind: string) => step(kind)?.artefacts[0]?.currentVersion;
  const timing = version("timeline"),
    animation = version("scenes"),
    sound = version("sound");
  if (
    !timing ||
    !animation ||
    !sound ||
    ["sound", "scenes", "timeline"].some((k) => step(k)?.state !== "approved")
  )
    fail("Approve the animation and mix before rendering.");
  const edit = animationSchema.parse(animation.content),
    audio = soundSchema.parse(sound.content);
  const timeline = timelineSchema.parse(timing.content);
  const clock = videoClock(timeline, brief.format);
  if (
    edit.totalFrames !== clock.totalFrames ||
    edit.timingId !== timing.id ||
    audio.animationId !== animation.id ||
    audio.timingId !== timing.id ||
    !audio.mix ||
    audio.stage !== "mix" ||
    edit.batches.some((b) => b.review !== "approved")
  )
    fail("The animation or mix is out of date. Approve matching versions first.");
  const mix = store.path(audio.mix.wav);
  const root = "render/" + project.id + "/";
  const out = store.path(root + data.jobId),
    dir = join(out, "work");
  const preset = data.preset ?? "4k60";
  progress.phase("Waiting for the graphics card", 0, 1);
  try {
    return await withGpuLock(
      deps.renderRedis,
      data.jobId,
      async () => {
        progress.phase("Preparing the approved scenes", 1, 5);
        await mkdir(out, { recursive: true });
        await rm(dir, { force: true, recursive: true });
        const src = store.path("animation/" + project.id + "/workspace/src");
        await readFile(join(src, "Video.tsx"));
        await cp(src, join(dir, "src"), {
          recursive: true,
          filter: async (file) => {
            const { lstat } = await import("node:fs/promises");
            if ((await lstat(file)).isSymbolicLink())
              fail("Remove symbolic links from the scene source.");
            return true;
          },
        });
        await prepareWorkspace({
          dir,
          clock,
          format: brief.format,
          batches: animationBatches(clock, brief.format),
          brief: {},
          task: "Render",
          narration: store.path(
            "voice/" + project.id + "/" + timeline.edits.buildId + "/narration.wav",
          ),
        });
        const key = await fingerprint(
          dir,
          JSON.stringify([preset, animation.id, studioProfile.render]),
        );
        const serveUrl = await bundleWorkspace(dir, signal);
        const { joins, ...media } = await renderMaster({
          serveUrl,
          out,
          cache: store.path(root + "chunks/" + key),
          mix,
          preset,
          totalFrames: clock.totalFrames,
          vertical: brief.format === "short",
          browserExecutable: files.chrome,
          signal,
          phase: (label, from, to) => progress.phase(label, from, to),
          fraction: (n) => progress.fraction(n),
          fallback: (chunk) =>
            deps.logger.warn(
              { chunk, jobId: data.jobId },
              "Vulkan failed, retrying with software GL",
            ),
        });
        progress.phase("Checking layout and on-screen text", 86, 91);
        const labels = new Map<string, number>();
        const toFrame = (f: number) => Math.floor((f * media.fps) / 60);
        const issues = await audit(serveUrl, 0, clock.totalFrames - 1, {
          browserExecutable: files.chrome,
          signal,
          onProgress: (n) => progress.fraction(n),
          onLabels: (frame, items) => {
            for (const text of items)
              labels.set(text, Math.min(labels.get(text) ?? Infinity, toFrame(frame)));
          },
        });
        const samples = Array.from(labels, ([text, frame]) => ({ text, frame })).sort(
          (a, b) => a.frame - b.frame,
        );
        progress.phase(
          "Checking the master, audio and narration",
          91,
          99,
          Math.max(10, media.frames / media.fps),
        );
        const { checks } = await runTool(
          "render_qc",
          {
            master: join(out, "master.mp4"),
            mix,
            joins,
            labels: samples,
            lines: clock.lines,
            frames: media.frames,
            fps: media.fps,
            width: media.width,
            height: media.height,
          },
          { ...tools, signal, timeoutMs: 7200000 },
        );
        const facts =
          researchContentSchema.safeParse(version("research")?.content).data?.facts ?? [];
        const missed = clock.cues.find(
          (c) =>
            !clock.lines.some(
              (l) =>
                l.id === c.line &&
                l.words.some(
                  (w) =>
                    w.w === c.word &&
                    Math.abs(Math.round((l.start + w.s) * 60) - c.frame) <=
                      studioProfile.cueToleranceFrames,
                ),
            ),
        );
        checks.push(
          {
            name: "Layout",
            status: issues.length ? "fail" : "pass",
            detail: issues.length
              ? issues
                  .slice(0, 5)
                  .map((i) => i.issue)
                  .join(" · ")
                  .slice(0, 1800)
              : "No overlap or overflow found at six-frame intervals.",
            frame: issues[0] ? toFrame(issues[0].from) : null,
          },
          {
            name: "Word cue bindings",
            status: missed ? "fail" : clock.cues.length ? "pass" : "warn",
            detail: missed
              ? "Check " + missed.name
              : clock.cues.length
                ? clock.cues.length +
                  " timeline cues match word positions. Review visible motion in the player."
                : "No named word cues. Check visual sync during playback.",
            frame: missed ? toFrame(missed.frame) : null,
          },
          numbersCheck(
            samples,
            facts
              .filter((f) => f.verifiedBy !== "unverified" && !f.disputed)
              .map((f) => f.claim + " " + f.value),
          ),
        );
        if (!samples.length)
          checks.push({
            name: "Text coverage",
            status: "warn",
            detail: "No SVG text was captured. Check lettering manually.",
            frame: null,
          });
        const story = renderSchema.parse({
          ...media,
          jobId: data.jobId,
          animationId: animation.id,
          soundId: sound.id,
          timingId: timing.id,
          override: null,
          checks,
        });
        return {
          kind: "render" as const,
          story,
          provider: "local",
          model: "Remotion",
          promptVersion: null,
          usage: { inputTokens: 0, outputTokens: 0 },
          costMicros: 0,
          durationMs: Math.round(performance.now() - started),
          attempts: [],
          warnings: checks.filter((c) => c.status !== "pass").map((c) => c.name),
        };
      },
      { signal },
    );
  } catch (err) {
    if (signal.aborted || err instanceof JobFailure) throw err;
    deps.logger.error({ err, jobId: data.jobId }, "Render failed");
    fail(
      "Render stopped. " +
        (err instanceof Error
          ? err.message.slice(0, 300)
          : "Check the scene files and available disk space.") +
        " Retry to reuse completed chunks.",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
