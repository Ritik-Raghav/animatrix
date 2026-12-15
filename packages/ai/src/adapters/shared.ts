import { ProviderUnavailable } from "../errors";
import type { ConnectionReport, ModelInfo } from "../types";

/** Runs a model listing and reports how long it took. */
export async function timed(
  list: () => Promise<ModelInfo[]>,
  version?: () => Promise<string | undefined>,
): Promise<ConnectionReport> {
  const started = performance.now();
  const [models, v] = await Promise.all([list(), version?.()]);
  return {
    latencyMs: Math.round(performance.now() - started),
    models,
    ...(v ? { version: v } : {}),
  };
}

export const START_HINT: Record<"ollama" | "lmstudio", string> = {
  ollama: "Start Ollama: open the app, or run ollama serve in a terminal. Then check again.",
  lmstudio: "Open LM Studio and start its local server from the Developer tab. Then check again.",
};

/**
 * fetch with a timeout and a caller's AbortSignal, turning network failures into
 * `ProviderUnavailable` with a fix hint.
 */
export async function localFetch(
  provider: "ollama" | "lmstudio",
  fetcher: typeof fetch,
  url: string,
  init: RequestInit & { timeoutMs: number; signal?: AbortSignal | undefined },
): Promise<Response> {
  const { timeoutMs, signal, ...rest } = init;
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    return await fetcher(url, {
      ...rest,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    const label = provider === "ollama" ? "Ollama" : "LM Studio";
    const reason = timeout.aborted ? "didn't answer in time" : "isn't running";
    throw new ProviderUnavailable(
      `${label} ${reason} at ${new URL(url).origin}.`,
      provider,
      START_HINT[provider],
    );
  }
}

/** Strips a trailing slash and a trailing `/v1`, so either form of base URL works. */
export function originOf(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "").replace(/\/v1$/, "");
}
