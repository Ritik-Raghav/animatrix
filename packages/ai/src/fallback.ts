import { isAiError } from "./errors";
import type { LlmAdapter, LlmProviderId } from "./types";

export interface ChainLink {
  provider: LlmProviderId;
  model: string;
  adapter: LlmAdapter;
}

export interface FallbackAttempt {
  provider: LlmProviderId;
  model: string;
  error: string;
  code: string;
}

export class FallbackExhausted extends Error {
  override name = "FallbackExhausted";
  constructor(
    readonly attempts: FallbackAttempt[],
    readonly last: unknown,
  ) {
    super(attempts.map((a) => `${a.provider}/${a.model}: ${a.error}`).join("; "));
  }
}

/**
 * ARCHITECTURE.md section 7.4: try the primary, then each fallback. Rate limits, outages,
 * missing models and refusals move on to the next model; auth and schema errors stop, since
 * another model won't fix them.
 */
export async function runWithFallback<T>(
  chain: readonly ChainLink[],
  run: (link: ChainLink) => Promise<T>,
  signal?: AbortSignal,
): Promise<{ result: T; link: ChainLink; attempts: FallbackAttempt[] }> {
  if (!chain.length) throw new Error("No model is set for this stage.");
  const attempts: FallbackAttempt[] = [];
  for (const [index, link] of chain.entries()) {
    signal?.throwIfAborted();
    try {
      return { result: await run(link), link, attempts };
    } catch (err) {
      if (!isAiError(err) || !err.fallback) throw err;
      attempts.push({
        provider: link.provider,
        model: link.model,
        error: err.message,
        code: err.code,
      });
      if (index === chain.length - 1) throw new FallbackExhausted(attempts, err);
    }
  }
  throw new Error("unreachable");
}
