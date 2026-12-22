import {
  asData,
  beatsPrompt,
  BEATS_PROMPT_VERSION,
  costMicros,
  HOOKS_PROMPT_VERSION,
  HOOKS_REVISION,
  hooksPrompt,
  runWithFallback,
} from "@animatrix/ai";
import {
  beatDraftSchema,
  beatsContentSchema,
  fmt,
  GENRES,
  hookDraftFor,
  hooksContentSchema,
  lintHook,
  openingBeats,
  pitchesContentSchema,
  researchContentSchema,
  totalSeconds,
  type Hook,
  type HooksContent,
  type BeatsContent,
  type LlmJobData,
  type ProjectBrief,
} from "@animatrix/shared";
import type { z } from "zod";
import { JobFailure, stageChain, type LlmProcessorDeps } from "./llm";
import { directionFor } from "../direction";
import { noProgress, type Progress } from "../progress";

/** How many times the writer revises hooks against the checker before showing them. */
const REVISION_ROUNDS = 2;

function invalid(message: string): never {
  throw new JobFailure({ code: "story", message });
}

/*
 * Steps 2a and 2b (PLAYBOOK sections 3 and 12). The hook lab writes five genuinely different
 * cold opens in the script format and gets each to 0 script_lint errors, as hooks.md did; the
 * beat sheet designs the whole video as beats, starting with the chosen hook's lines.
 */
export async function generateStory(
  deps: LlmProcessorDeps,
  data: Extract<LlmJobData, { kind: "step_run" }>,
  kind: "hooks" | "beats",
  brief: ProjectBrief,
  signal: AbortSignal,
  progress: Progress = noProgress,
) {
  const steps = await deps.db.step.findMany({
    where: {
      projectId: data.projectId,
      state: "approved",
      kind: { in: ["pitches", "research", "hooks"] },
    },
    include: { artefacts: { include: { currentVersion: true } } },
  });
  function approved(name: "pitches" | "research" | "hooks") {
    const v = steps.find((s) => s.kind === name)?.artefacts[0]?.currentVersion;
    if (!v) invalid("Approve the earlier steps first.");
    return v;
  }
  const choice = approved("pitches");
  const pitch = pitchesContentSchema.parse(choice.content).pitches[choice.choice ?? 0];
  const research = researchContentSchema.parse(approved("research").content);
  // Disputed facts stay out; the rest go in with whether a quote check or the creator verified them.
  const facts = research.facts.flatMap((f, i) =>
    f.disputed
      ? []
      : [{ id: i + 1, claim: f.claim, value: f.value, verified: f.verifiedBy !== "unverified" }],
  );
  const { direction, settings } = await directionFor(deps.db, data.workspaceId, brief, kind);
  const wpm = settings.wordsPerMinute;
  const { lint } = GENRES[brief.genre];
  const target = totalSeconds(research);
  const selection = kind === "beats" ? approved("hooks") : null;
  const options = selection ? hooksContentSchema.parse(selection.content) : null;
  const hook = options?.hooks[selection?.choice ?? -1];
  if (kind === "beats" && !hook) invalid("Choose an opening in Hook lab first.");
  const chain = await stageChain(deps, data, kind);
  const started = performance.now();
  const usage = { inputTokens: 0, outputTokens: 0 };
  let costs = 0;
  let model = "";
  let provider = chain[0]!.provider;
  const allAttempts: Awaited<ReturnType<typeof runWithFallback>>["attempts"] = [];
  async function ask<T>(system: string, content: string, schema: z.ZodType<T>) {
    const { result, link, attempts } = await runWithFallback(
      chain,
      (l) =>
        l.adapter.generateStructured(
          { model: l.model, system, messages: [{ role: "user", content }] },
          schema,
          signal,
        ),
      signal,
    );
    usage.inputTokens += result.usage.inputTokens;
    usage.outputTokens += result.usage.outputTokens;
    costs += costMicros(link.provider, link.model, result.usage);
    model = result.model;
    provider = link.provider;
    allAttempts.push(...attempts);
    return result.data;
  }
  const material = asData(
    "material",
    JSON.stringify({
      pitch,
      idea: research.idea,
      destination: research.destination,
      progress: research.progress,
      titles: research.titles,
      facts,
      acts: research.acts,
      hook,
      note: data.note,
    }),
  );
  const warnings: string[] = [];
  const done = (story: HooksContent | BeatsContent, version: string) => ({
    story,
    kind,
    model,
    provider,
    usage,
    promptVersion: version,
    durationMs: Math.round(performance.now() - started),
    costMicros: costs,
    warnings,
    attempts: allAttempts,
  });

  if (kind === "hooks") {
    const hookRules = hooksPrompt(direction);
    const hookDraftSchema = hookDraftFor(brief.genre);
    progress.phase("Writing five cold opens", 5, 55, 90);
    const draft = await ask(hookRules, material, hookDraftSchema);
    let hooks: Hook[] = draft.hooks.slice(0, 5).map((h) => ({
      ...h,
      lines: h.lines.filter((l) => l.text.trim() && l.visual.trim() && l.jobs.length),
    }));
    if (hooks.length < 2 || hooks.some((h) => !h.lines.length))
      invalid("The hook lab didn’t return five usable cold opens. Try writing again.");
    const errors = (h: Hook) => lintHook(h, wpm, brief, lint).findings.filter((f) => f.severity === "error"); // prettier-ignore
    // As hooks.md did: every hook passes script_lint before the creator sees it.
    for (let round = 0; round < REVISION_ROUNDS; round++) {
      const failing = hooks.flatMap((h, i) => (errors(h).length ? [i] : []));
      if (!failing.length) break;
      progress.phase(
        `Fixing ${failing.length} ${failing.length === 1 ? "hook" : "hooks"} the checker flagged (round ${round + 1} of ${REVISION_ROUNDS})`,
        55 + round * 20,
        75 + round * 20,
        60,
      );
      const revised = await ask(
        hookRules + HOOKS_REVISION,
        asData(
          "hooks",
          JSON.stringify(
            failing.map((i) => ({
              hook: hooks[i],
              findings: errors(hooks[i]!).map((f) => ({
                line: f.line,
                at: fmt(f.time),
                code: f.code,
                message: f.message,
              })),
            })),
          ),
        ),
        hookDraftSchema,
      );
      if (revised.hooks.length !== failing.length) break;
      hooks = hooks.map((h, i) => {
        const at = failing.indexOf(i);
        const next = revised.hooks[at];
        if (at < 0 || !next?.lines.length) return h;
        return errors(next).length <= errors(h).length ? next : h;
      });
    }
    const failing = hooks.filter((h) => errors(h).length).length;
    if (failing)
      warnings.push(
        `${failing} ${failing === 1 ? "hook still has" : "hooks still have"} checker errors after ${REVISION_ROUNDS} revisions.`,
      );
    const parsed = hooksContentSchema.safeParse({ hooks, wpm });
    if (!parsed.success) invalid("The cold opens didn’t fit the hook lab. Try writing again.");
    return done(parsed.data, HOOKS_PROMPT_VERSION);
  }

  const cold = hook!.lines.length;
  progress.phase("Designing the beat sheet", 5, 95, 120);
  const sheet = await ask(beatsPrompt(direction, { cold, target }), material, beatDraftSchema);
  if (!sheet.beats.length) invalid("The beat sheet came back empty. Try writing again.");
  const parsed = beatsContentSchema.safeParse({
    visualLanguage: sheet.visualLanguage.filter((r) => r.element.trim() && r.rule.trim()),
    beats: [
      ...openingBeats(hook!, options!.wpm, sheet.coldOpen),
      ...sheet.beats.slice(0, 120 - cold).map((b) => ({
        ...b,
        act: b.act.slice(0, 160),
        onScreen: b.onScreen.slice(0, 300),
        jobs: b.jobs.length ? [...new Set(b.jobs)] : ["answer"],
        seconds: Math.min(840, Math.max(1, Math.round(b.seconds))),
      })),
    ],
  });
  if (!parsed.success) invalid("The beats didn’t fit the beat sheet. Try writing again.");
  return done(parsed.data, BEATS_PROMPT_VERSION);
}
