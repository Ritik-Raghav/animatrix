import { createCliAdapter } from "./adapters/cli";
import { createAnthropicAdapter } from "./adapters/anthropic";
import { createGeminiAdapter } from "./adapters/gemini";
import { createLmStudioAdapter } from "./adapters/lmstudio";
import { createOllamaAdapter } from "./adapters/ollama";
import { createOpenAiAdapter } from "./adapters/openai";
import type { AdapterOptions, LlmAdapter, LlmProviderId } from "./types";

const FACTORIES: Record<LlmProviderId, (options: AdapterOptions) => LlmAdapter> = {
  claudeCode: (options) => createCliAdapter("claudeCode", options),
  codex: (options) => createCliAdapter("codex", options),
  antigravity: (options) => createCliAdapter("antigravity", options),
  anthropic: createAnthropicAdapter,
  openai: createOpenAiAdapter,
  gemini: createGeminiAdapter,
  ollama: createOllamaAdapter,
  lmstudio: createLmStudioAdapter,
};

/** The one way to get an adapter: no provider-specific code lives outside its adapter. */
export function createAdapter(provider: LlmProviderId, options: AdapterOptions = {}): LlmAdapter {
  return FACTORIES[provider](options);
}

export type AdapterFactory = typeof createAdapter;
