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
import { isEmbeddingModel } from "./ollama";
import { localFetch, originOf, timed } from "./shared";

const PROVIDER = "lmstudio";
const LIST_TIMEOUT_MS = 3_000;
const GENERATE_TIMEOUT_MS = 15 * 60_000;

interface NativeModel {
  type?: string;
  key: string;
  display_name?: string;
  params_string?: string | null;
  quantization?: { name?: string | null } | null;
  size_bytes?: number;
  max_context_length?: number | null;
}

/** LM Studio 0.4+ native list (`/api/v1/models`): only language models. */
export function parseLmStudioModels(body: unknown): ModelInfo[] {
  const models = (body as { models?: NativeModel[] } | null)?.models ?? [];
  return models
    .filter((m) => m.type === "llm")
    .map((m) => {
      const paramsB = parseParams(m.params_string);
      return {
        id: m.key,
        ...(m.display_name ? { label: m.display_name } : {}),
        ...(paramsB !== undefined ? { paramsB } : {}),
        ...(m.quantization?.name ? { quantization: m.quantization.name } : {}),
        ...(m.size_bytes ? { sizeBytes: m.size_bytes } : {}),
        ...(m.max_context_length ? { contextLength: m.max_context_length } : {}),
      };
    });
}

/** The OpenAI-compatible list (`/v1/models`), used by LM Studio versions before 0.4. */
export function parseOpenAiModelList(body: unknown): ModelInfo[] {
  const models = (body as { data?: { id: string }[] } | null)?.data ?? [];
  return models.filter((m) => !isEmbeddingModel(m.id)).map((m) => ({ id: m.id }));
}

function finish(reason: string | null | undefined): FinishReason {
  if (reason === "stop") return "stop";
  if (reason === "length") return "length";
  return "other";
}

/** LM Studio's OpenAI-compatible server, with a `json_schema` response format for JSON. */
export function createLmStudioAdapter(options: AdapterOptions): LlmAdapter {
  const origin = originOf(options.baseUrl ?? LLM_REGISTRY.lmstudio.defaultBaseUrl!);
  const fetcher = options.fetch ?? fetch;

  async function request(
    path: string,
    init: RequestInit & { timeoutMs: number; signal?: AbortSignal | undefined },
  ) {
    const res = await localFetch(PROVIDER, fetcher, origin + path, init);
    const text = await res.text();
    return { res, text };
  }

  function fail(status: number, text: string): never {
    let message = text;
    try {
      const parsed = JSON.parse(text) as { error?: string | { message?: string } };
      message = typeof parsed.error === "string" ? parsed.error : (parsed.error?.message ?? text);
    } catch {
      // keep the raw text
    }
    throw errorFromStatus(status, message || `LM Studio returned ${status}.`, PROVIDER);
  }

  async function listModels(signal?: AbortSignal) {
    const native = await request("/api/v1/models", { timeoutMs: LIST_TIMEOUT_MS, signal });
    if (native.res.ok) return parseLmStudioModels(JSON.parse(native.text));
    const compat = await request("/v1/models", { timeoutMs: LIST_TIMEOUT_MS, signal });
    if (!compat.res.ok) fail(compat.res.status, compat.text);
    return parseOpenAiModelList(JSON.parse(compat.text));
  }

  async function call(
    req: TextRequest,
    signal: AbortSignal | undefined,
    schema?: unknown,
  ): Promise<TextResult> {
    const { res, text } = await request("/v1/chat/completions", {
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
        ...(req.maxOutputTokens ? { max_tokens: req.maxOutputTokens } : {}),
        ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        ...(schema
          ? {
              response_format: {
                type: "json_schema",
                json_schema: { name: "result", strict: true, schema },
              },
            }
          : {}),
      }),
    });
    if (!res.ok) fail(res.status, text);
    const body = JSON.parse(text) as {
      model?: string;
      choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const choice = body.choices?.[0];
    return {
      text: choice?.message?.content ?? "",
      usage: {
        inputTokens: body.usage?.prompt_tokens ?? 0,
        outputTokens: body.usage?.completion_tokens ?? 0,
      },
      model: body.model ?? req.model,
      finishReason: finish(choice?.finish_reason),
    };
  }

  return {
    provider: PROVIDER,
    listModels,
    generateText: (req, signal) => call(req, signal),
    generateStructured: <T>(req: TextRequest, schema: z.ZodType<T>, signal?: AbortSignal) => {
      const json = jsonSchemaOf(schema);
      return generateWithRepair(PROVIDER, req, schema, (r) => call(r, signal, json));
    },
    testConnection: (signal) => timed(() => listModels(signal)),
  };
}
