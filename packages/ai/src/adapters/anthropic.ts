import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { errorFromStatus, ProviderUnavailable, RefusalError, SchemaError } from "../errors";
import { cloudModel, isCloudModelAllowed } from "../registry";
import type {
  AdapterOptions,
  FinishReason,
  LlmAdapter,
  ModelInfo,
  StructuredResult,
  TextRequest,
  TextResult,
} from "../types";
import { timed } from "./shared";

const PROVIDER = "anthropic";
/** Server-side refusal fallback (Fable 5.2, Opus 5.5, Sonnet 5.5): reruns a decline in-call. */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const DEFAULT_MAX_OUTPUT = 16_000;

function finish(reason: string | null): FinishReason {
  if (reason === "end_turn" || reason === "stop_sequence") return "stop";
  if (reason === "max_tokens") return "length";
  if (reason === "refusal") return "refusal";
  return "other";
}

function normalise(err: unknown) {
  if (err instanceof Anthropic.APIConnectionError) {
    return new ProviderUnavailable("Couldn't reach the Claude API.", PROVIDER);
  }
  if (err instanceof Anthropic.APIError) {
    const status = err.status as number | undefined;
    const headers = err.headers as Headers | undefined;
    return errorFromStatus(status, err.message, PROVIDER, headers?.get("retry-after"));
  }
  return err;
}

/** Claude through the official SDK, using structured outputs for JSON. */
export function createAnthropicAdapter(options: AdapterOptions): LlmAdapter {
  const client = new Anthropic({
    apiKey: options.apiKey ?? null,
    maxRetries: options.maxRetries ?? 1,
    timeout: options.timeoutMs ?? 120_000,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });

  function params(req: TextRequest) {
    const fallback = cloudModel(PROVIDER, req.model)?.serverFallback === true;
    return {
      model: req.model,
      max_tokens: req.maxOutputTokens ?? DEFAULT_MAX_OUTPUT,
      ...(req.system ? { system: req.system } : {}),
      messages: req.messages,
      ...(fallback ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {}),
    };
  }

  async function listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    try {
      const models: ModelInfo[] = [];
      for await (const model of client.models.list({ limit: 100 }, { signal })) {
        models.push({
          id: model.id,
          label: model.display_name,
          ...(model.max_input_tokens ? { contextLength: model.max_input_tokens } : {}),
        });
      }
      return models.filter((m) => isCloudModelAllowed(PROVIDER, m.id));
    } catch (err) {
      throw normalise(err);
    }
  }

  return {
    provider: PROVIDER,
    listModels,

    async generateText(req, signal): Promise<TextResult> {
      try {
        const res = await client.beta.messages.create(
          { ...params(req), stream: false },
          { signal },
        );
        if (res.stop_reason === "refusal") throw new RefusalError("Claude declined.", PROVIDER);
        const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
        return {
          text,
          usage: { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens },
          model: res.model,
          finishReason: finish(res.stop_reason),
        };
      } catch (err) {
        throw normalise(err);
      }
    },

    async generateStructured<T>(
      req: TextRequest,
      schema: z.ZodType<T>,
      signal?: AbortSignal,
    ): Promise<StructuredResult<T>> {
      try {
        const res = await client.beta.messages.parse(
          { ...params(req), output_config: { format: betaZodOutputFormat(schema) } },
          { signal },
        );
        if (res.stop_reason === "refusal") throw new RefusalError("Claude declined.", PROVIDER);
        if (res.parsed_output === null || res.parsed_output === undefined) {
          throw new SchemaError(
            res.stop_reason === "max_tokens"
              ? "Claude ran out of output tokens before finishing."
              : "Claude's answer didn't match the expected shape.",
            PROVIDER,
          );
        }
        return {
          data: res.parsed_output,
          usage: { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens },
          model: res.model,
          repaired: false,
        };
      } catch (err) {
        throw normalise(err);
      }
    },

    testConnection: (signal) => timed(() => listModels(signal)),
  };
}
