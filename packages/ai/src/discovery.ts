import { createAdapter } from "./create-adapter";
import { isAiError, ProviderUnavailable } from "./errors";
import { localTiers, type StageTiers } from "./registry";
import type { ModelInfo } from "./types";

export type LocalProviderId = "ollama" | "lmstudio";

export interface LocalRuntime {
  provider: LocalProviderId;
  baseUrl: string;
  reachable: boolean;
  version?: string;
  latencyMs?: number;
  models: (ModelInfo & { tiers: StageTiers })[];
  /** Why it isn't usable, and what to do about it. */
  error?: string;
  hint?: string;
}

/** Asks one local runtime what it has. Never throws and never saves anything (F04-T15). */
export async function probeLocal(
  provider: LocalProviderId,
  baseUrl: string,
  fetcher?: typeof fetch,
  signal?: AbortSignal,
): Promise<LocalRuntime> {
  const adapter = createAdapter(provider, { baseUrl, ...(fetcher ? { fetch: fetcher } : {}) });
  try {
    const report = await adapter.testConnection(signal);
    return {
      provider,
      baseUrl,
      reachable: true,
      latencyMs: report.latencyMs,
      ...(report.version ? { version: report.version } : {}),
      models: report.models.map((m) => ({ ...m, tiers: localTiers(m.paramsB, m.id) })),
    };
  } catch (err) {
    return {
      provider,
      baseUrl,
      reachable: false,
      models: [],
      error: isAiError(err) ? err.message : "The local server gave an unexpected answer.",
      ...(err instanceof ProviderUnavailable && err.hint ? { hint: err.hint } : {}),
    };
  }
}

/** Probes Ollama and LM Studio together (ARCHITECTURE.md section 7.4a). */
export function discoverLocal(
  urls: Record<LocalProviderId, string>,
  fetcher?: typeof fetch,
  signal?: AbortSignal,
): Promise<LocalRuntime[]> {
  return Promise.all([
    probeLocal("ollama", urls.ollama, fetcher, signal),
    probeLocal("lmstudio", urls.lmstudio, fetcher, signal),
  ]);
}
