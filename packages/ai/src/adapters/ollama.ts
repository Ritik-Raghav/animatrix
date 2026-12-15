import type { z } from "zod";
import { errorFromStatus } from "../errors";
import { LLM_REGISTRY, parseParams } from "../registry";
import { generateWithRepair, jsonSchemaOf } from "../structured";
import type {
  AdapterOptions,
  FinishReason,
  LlmAdapter,
  ModelInfo,
  TextRequest,
  TextResult,
} from "../types";
import { localFetch, originOf, timed } from "./shared";

const PROVIDER = "ollama";
const LIST_TIMEOUT_MS = 3_000;
/** Local generation on a laptop GPU can be slow; a script takes minutes. */
const GENERATE_TIMEOUT_MS = 15 * 60_000;
/** Enough room for prompts with research notes (F04 capability check asks for 8k+). */
const CONTEXT_TOKENS = 8_192;

interface OllamaTag {
  name: string;
  size?: number;
  details?: {
    family?: string;
    families?: string[] | null;
    parameter_size?: string;
    quantization_level?: string;
  };
}

/** Embedding-only models can't write; Ollama lists them alongside chat models. */
export function isEmbeddingModel(name: string, families: readonly string[] = []): boolean {
  return /embed|bge|minilm|e5-|nomic-bert/i.test(name) || families.some((f) => /bert/i.test(f));
}

export function parseOllamaTags(body: unknown): ModelInfo[] {
  const models = (body as { models?: OllamaTag[] } | null)?.models ?? [];
  return models
    .filter(
      (m) => !isEmbeddingModel(m.name, [m.details?.family ?? "", ...(m.details?.families ?? [])]),
    )
    .map((m) => {
      const paramsB = parseParams(m.details?.parameter_size);
      return {
        id: m.name,
        ...(paramsB !== undefined ? { paramsB } : {}),
        ...(m.details?.quantization_level ? { quantization: m.details.quantization_level } : {}),
        ...(m.size ? { sizeBytes: m.size } : {}),
      };
    });
}

function finish(reason: string | undefined): FinishReason {
  if (reason === "stop") return "stop";
  if (reason === "length") return "length";
  return "other";
}

/** Ollama's native API (`/api/chat` with a JSON Schema in `format`). */
export function createOllamaAdapter(options: AdapterOptions): LlmAdapter {
  const origin = originOf(options.baseUrl ?? LLM_REGISTRY.ollama.defaultBaseUrl!);
  const fetcher = options.fetch ?? fetch;

  async function json(
    path: string,
    init: RequestInit & { timeoutMs: number; signal?: AbortSignal | undefined },
  ) {
    const res = await localFetch(PROVIDER, fetcher, origin + path, init);
    const text = await res.text();
    if (!res.ok) {
      let message = text;
      try {
        message = (JSON.parse(text) as { error?: string }).error ?? text;
      } catch {
        // keep the raw text
      }
      throw errorFromStatus(res.status, message || `Ollama returned ${res.status}.`, PROVIDER);
    }
    return JSON.parse(text) as unknown;
  }

  async function listModels(signal?: AbortSignal) {
    return parseOllamaTags(await json("/api/tags", { timeoutMs: LIST_TIMEOUT_MS, signal }));
  }

  async function call(
    req: TextRequest,
    signal: AbortSignal | undefined,
    format?: unknown,
  ): Promise<TextResult> {
    const body = await json("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      timeoutMs: options.timeoutMs ?? GENERATE_TIMEOUT_MS,
      signal,
      body: JSON.stringify({
        model: req.model,
        stream: false,
        messages: [
          ...(req.system ? [{ role: "system", content: req.system }] : []),
          ...req.messages,
        ],
        ...(format ? { format } : {}),
        options: {
          num_ctx: CONTEXT_TOKENS,
          ...(req.maxOutputTokens ? { num_predict: req.maxOutputTokens } : {}),
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        },
      }),
    });
    const res = body as {
      model?: string;
      message?: { content?: string };
      done_reason?: string;
      prompt_eval_count?: number;
      eval_count?: number;
    };
    return {
      text: res.message?.content ?? "",
      usage: { inputTokens: res.prompt_eval_count ?? 0, outputTokens: res.eval_count ?? 0 },
      model: res.model ?? req.model,
      finishReason: finish(res.done_reason),
    };
  }

  return {
    provider: PROVIDER,
    listModels,
    generateText: (req, signal) => call(req, signal),
    generateStructured: <T>(req: TextRequest, schema: z.ZodType<T>, signal?: AbortSignal) => {
      const format = jsonSchemaOf(schema);
      return generateWithRepair(PROVIDER, req, schema, (r) => call(r, signal, format));
    },
    testConnection: (signal) =>
      timed(
        () => listModels(signal),
        async () =>
          (
            (await json("/api/version", { timeoutMs: LIST_TIMEOUT_MS, signal })) as {
              version?: string;
            }
          ).version,
      ),
  };
}
