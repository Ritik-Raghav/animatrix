import {
  checkModel,
  createAdapter,
  isAiError,
  ProviderUnavailable,
  pullOllamaModel,
  PullError,
  type AdapterFactory,
  type CapabilityResult,
} from "@animatrix/ai";
import type { Database } from "@animatrix/db";
import type { CapabilityView, JobError, LlmJobData, LocalJobProgress } from "@animatrix/shared";
import type { Logger } from "pino";

export interface LocalJobDeps {
  db: Database;
  logger: Logger;
  localUrls: { ollama: string; lmstudio: string };
  createAdapter?: AdapterFactory;
  fetch?: typeof fetch;
  /** How often progress is written and cancellation is checked. */
  tickMs?: number;
}

type PullData = Extract<LlmJobData, { kind: "pull_model" }>;
type CheckData = Extract<LlmJobData, { kind: "check_model" }>;

/**
 * Writes progress at most once a tick and notices when the creator cancels: the API marks the
 * job cancelled and this aborts the work in hand (ARCHITECTURE.md section 7.4a).
 */
function tracker(deps: LocalJobDeps, jobId: string, initial: LocalJobProgress) {
  const controller = new AbortController();
  let progress = initial;
  let last = 0;
  let writing: Promise<unknown> = Promise.resolve();
  const tickMs = deps.tickMs ?? 1_000;

  async function flush() {
    const row = await deps.db.job.findUnique({ where: { id: jobId }, select: { state: true } });
    if (row?.state === "cancelled") {
      controller.abort();
      return;
    }
    const percent =
      progress.total > 0
        ? Math.min(99, Math.floor((progress.completed / progress.total) * 100))
        : 0;
    await deps.db.job.updateMany({
      where: { id: jobId, state: "running" },
      data: { result: progress, progress: percent },
    });
  }

  // Checks for a cancel even when the work reports nothing (a long check).
  const poll = setInterval(() => {
    writing = writing.then(flush).catch(() => undefined);
  }, tickMs * 2);

  return {
    signal: controller.signal,
    update(changes: Partial<LocalJobProgress>, force = false) {
      progress = { ...progress, ...changes };
      const now = Date.now();
      if (!force && now - last < tickMs) return;
      last = now;
      writing = writing.then(flush).catch(() => undefined);
    },
    get progress() {
      return progress;
    },
    async stop() {
      clearInterval(poll);
      await writing;
    },
  };
}

async function saveCapability(
  db: Database,
  provider: "ollama" | "lmstudio",
  model: string,
  result: CapabilityResult,
): Promise<CapabilityView> {
  const data = {
    jsonOk: result.jsonPasses >= 2,
    jsonPasses: result.jsonPasses,
    jsonTries: result.jsonTries,
    contextOk: result.contextOk,
    latencyMs: result.latencyMs,
    tokensPerSec: result.tokensPerSec,
    tier: result.verdict === "ok" ? ("supported" as const) : ("weak" as const),
    checkedAt: new Date(),
  };
  const row = await db.modelCapability.upsert({
    where: { provider_model: { provider, model } },
    create: { provider, model, ...data },
    update: data,
  });
  return {
    provider,
    model,
    jsonPasses: row.jsonPasses,
    jsonTries: row.jsonTries,
    contextOk: row.contextOk,
    tokensPerSec: row.tokensPerSec,
    verdict: result.verdict,
    checkedAt: row.checkedAt.toISOString(),
  };
}

function failure(err: unknown): JobError {
  if (err instanceof PullError)
    return { code: "download", message: `Ollama couldn't download it: ${err.message}` };
  if (err instanceof ProviderUnavailable) {
    return { code: "unavailable", message: err.message, ...(err.hint ? { hint: err.hint } : {}) };
  }
  if (isAiError(err)) return { code: err.code, message: err.message };
  return { code: "internal", message: "Something went wrong. It has been logged." };
}

async function isCancelled(db: Database, jobId: string) {
  const row = await db.job.findUnique({ where: { id: jobId }, select: { state: true } });
  return row?.state === "cancelled";
}

async function runLocalJob(
  deps: LocalJobDeps,
  data: PullData | CheckData,
  work: (t: ReturnType<typeof tracker>) => Promise<void>,
) {
  const { db } = deps;
  // Cancelled while it waited in the queue.
  const claimed = await db.job.updateMany({
    where: { id: data.jobId, state: { in: ["queued", "running"] } },
    data: { state: "running", startedAt: new Date(), attempts: { increment: 1 } },
  });
  if (!claimed.count) return;
  const t = tracker(deps, data.jobId, {
    provider: data.kind === "pull_model" ? "ollama" : data.provider,
    model: data.model,
    phase: data.kind === "pull_model" ? "downloading" : "checking",
    status: "",
    completed: 0,
    total: 0,
    capability: null,
  });
  try {
    await work(t);
    await t.stop();
    await db.job.updateMany({
      where: { id: data.jobId, state: "running" },
      data: {
        state: "succeeded",
        progress: 100,
        finishedAt: new Date(),
        result: { ...t.progress, phase: "done" },
      },
    });
  } catch (err) {
    await t.stop();
    if (t.signal.aborted || (await isCancelled(db, data.jobId))) {
      await db.job.update({
        where: { id: data.jobId },
        data: { result: { ...t.progress, phase: "cancelled" } },
      });
      return;
    }
    const error = failure(err);
    if (error.code === "internal")
      deps.logger.error({ err, jobId: data.jobId }, "local model job crashed");
    await db.job.updateMany({
      where: { id: data.jobId, state: "running" },
      data: { state: "failed", finishedAt: new Date(), error, result: t.progress },
    });
    throw err;
  }
}

async function check(
  deps: LocalJobDeps,
  provider: "ollama" | "lmstudio",
  model: string,
  t: ReturnType<typeof tracker>,
) {
  const adapter = (deps.createAdapter ?? createAdapter)(provider, {
    baseUrl: deps.localUrls[provider],
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
  });
  t.update({ phase: "checking", status: "Starting the check" }, true);
  const result = await checkModel(adapter, model, {
    signal: t.signal,
    onStep: (step) => t.update({ status: step }, true),
  });
  t.update(
    { capability: await saveCapability(deps.db, provider, model, result), status: "Checked" },
    true,
  );
}

/** Downloads a recommended model through Ollama, then checks it straight away. */
export function pullModel(deps: LocalJobDeps, data: PullData) {
  return runLocalJob(deps, data, async (t) => {
    await pullOllamaModel({
      baseUrl: deps.localUrls.ollama,
      model: data.model,
      signal: t.signal,
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
      onProgress: (p) => t.update({ status: p.status, completed: p.completed, total: p.total }),
    });
    t.update({ status: "Downloaded" }, true);
    try {
      await check(deps, "ollama", data.model, t);
    } catch (err) {
      if (t.signal.aborted) throw err;
      // The download stands even if the check can't run now; it can be run again.
      t.update({ checkError: failure(err).message }, true);
    }
  });
}

/** Re-runs the capability check and speed test on an installed model. */
export function checkInstalledModel(deps: LocalJobDeps, data: CheckData) {
  return runLocalJob(deps, data, (t) => check(deps, data.provider, data.model, t));
}
