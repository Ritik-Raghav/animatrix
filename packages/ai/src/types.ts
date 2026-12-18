import type { z } from "zod";

/** Every LLM provider Animatrix can talk to. Adding one means adding it to the registry. */
export { LLM_PROVIDERS, type LlmProviderId } from "@animatrix/shared";
import type { LlmProviderId } from "@animatrix/shared";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface TextRequest {
  webSearch?: boolean;
  model: string;
  system?: string;
  messages: ChatMessage[];
  /** Upper bound on output tokens, including any thinking the model does. */
  maxOutputTokens?: number;
  /** Ignored for models whose provider fixes sampling (the registry says which). */
  temperature?: number;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export type FinishReason = "stop" | "length" | "refusal" | "other";

export interface TextResult {
  sourceUrls?: string[];
  text: string;
  usage: Usage;
  /** The model that actually answered (a server-side fallback can change it). */
  model: string;
  finishReason: FinishReason;
}

export interface StructuredResult<T> {
  data: T;
  usage: Usage;
  model: string;
  /** True when the first answer failed validation and a repair round fixed it. */
  repaired: boolean;
}

export interface ModelInfo {
  id: string;
  label?: string;
  /** Parameter count in billions, for local models. */
  paramsB?: number;
  quantization?: string;
  sizeBytes?: number;
  contextLength?: number;
}

export interface ConnectionReport {
  latencyMs: number;
  models: ModelInfo[];
  /** Runtime version, for local providers. */
  version?: string;
}

/**
 * A coding run in one folder (Animation, F16): the agent may read the folder, edit only the
 * `writable` paths and run only the listed commands, which are fixed scripts in that folder.
 */
export interface AgentRequest {
  model: string;
  system: string;
  prompt: string;
  /** An absolute folder the agent works in. */
  cwd: string;
  /** Folders inside `cwd`, relative, that it may create and edit files in. */
  writable: string[];
  /** Commands it may run, relative to `cwd` (e.g. `./tools/check`), with any arguments. */
  commands: string[];
  /** Web search only (no page fetching): to find real links, as the Sound step's picks need. */
  webSearch?: boolean;
  timeoutMs: number;
}

export interface LlmAdapter {
  readonly provider: LlmProviderId;
  /** Only signed-in coding accounts (Claude Code, Codex) can run as an agent. */
  runAgent?(req: AgentRequest, signal?: AbortSignal): Promise<TextResult>;
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  generateText(req: TextRequest, signal?: AbortSignal): Promise<TextResult>;
  generateStructured<T>(
    req: TextRequest,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<StructuredResult<T>>;
  /** Lists models and measures latency. Throws a normalised `AiError` on failure. */
  testConnection(signal?: AbortSignal): Promise<ConnectionReport>;
}

export interface AdapterOptions {
  apiKey?: string;
  baseUrl?: string;
  /** Injected in tests; defaults to the global fetch. */
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Cloud SDK retries; tests turn them off. */
  maxRetries?: number;
}
