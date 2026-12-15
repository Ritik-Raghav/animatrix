import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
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

const PROVIDER = "openai";
const DEFAULT_MAX_OUTPUT = 16_000;

function normalise(err: unknown) {
  if (err instanceof OpenAI.APIConnectionError) {
    return new ProviderUnavailable("Couldn't reach the OpenAI API.", PROVIDER);
  }
  if (err instanceof OpenAI.APIError) {
    const status = err.status as number | undefined;
    const headers = err.headers as Headers | undefined;
    return errorFromStatus(status, err.message, PROVIDER, headers?.get("retry-after"));
  }
  return err;
}

type Output = OpenAI.Responses.Response["output"];

function refused(output: Output): boolean {
  return output.some(
    (item) => item.type === "message" && item.content.some((part) => part.type === "refusal"),
  );
}

function finish(res: OpenAI.Responses.Response): FinishReason {
  if (refused(res.output)) return "refusal";
  if (res.status === "incomplete") {
    return res.incomplete_details?.reason === "max_output_tokens" ? "length" : "other";
  }
  return res.status === "completed" ? "stop" : "other";
}

/** OpenAI through the official SDK and the Responses API. */
export function createOpenAiAdapter(options: AdapterOptions): LlmAdapter {
  const client = new OpenAI({
    apiKey: options.apiKey ?? "",
    maxRetries: options.maxRetries ?? 1,
    timeout: options.timeoutMs ?? 120_000,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });

  function body(req: TextRequest) {
    const sampling = cloudModel(PROVIDER, req.model)?.sampling === true;
    return {
      model: req.model,
      input: req.messages,
      max_output_tokens: req.maxOutputTokens ?? DEFAULT_MAX_OUTPUT,
      ...(req.system ? { instructions: req.system } : {}),
      ...(sampling && req.temperature !== undefined ? { temperature: req.temperature } : {}),
    };
  }

  const usageOf = (res: OpenAI.Responses.Response) => ({
    inputTokens: res.usage?.input_tokens ?? 0,
    outputTokens: res.usage?.output_tokens ?? 0,
  });

  async function listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    try {
      const models: ModelInfo[] = [];
      for await (const model of client.models.list({ signal })) {
        if (isCloudModelAllowed(PROVIDER, model.id)) models.push({ id: model.id });
      }
      return models;
    } catch (err) {
      throw normalise(err);
    }
  }

  return {
    provider: PROVIDER,
    listModels,

    async generateText(req, signal): Promise<TextResult> {
      try {
        const res = await client.responses.create({ ...body(req), stream: false }, { signal });
        const reason = finish(res);
        if (reason === "refusal") throw new RefusalError("The model declined.", PROVIDER);
        return {
          text: res.output_text,
          usage: usageOf(res),
          model: res.model,
          finishReason: reason,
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
        const res = await client.responses.parse(
          { ...body(req), text: { format: zodTextFormat(schema, "result") } },
          { signal },
        );
        const reason = finish(res);
        if (reason === "refusal") throw new RefusalError("The model declined.", PROVIDER);
        if (res.output_parsed === null || res.output_parsed === undefined) {
          throw new SchemaError(
            reason === "length"
              ? "The model ran out of output tokens before finishing."
              : "The model's answer didn't match the expected shape.",
            PROVIDER,
          );
        }
        return {
          data: res.output_parsed,
          usage: usageOf(res),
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
