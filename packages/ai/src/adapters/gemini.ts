import {
  ApiError,
  FinishReason as GeminiFinish,
  GoogleGenAI,
  type GenerateContentResponse,
} from "@google/genai";
import type { z } from "zod";
import { errorFromStatus, ProviderUnavailable, RefusalError } from "../errors";
import { cloudModel, isCloudModelAllowed } from "../registry";
import { generateWithRepair, jsonSchemaOf } from "../structured";
import type {
  AdapterOptions,
  FinishReason,
  LlmAdapter,
  ModelInfo,
  TextRequest,
  TextResult,
} from "../types";
import { timed } from "./shared";

const PROVIDER = "gemini";
const DEFAULT_MAX_OUTPUT = 16_000;
const BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);

function normalise(err: unknown) {
  if (err instanceof ApiError) return errorFromStatus(err.status, err.message, PROVIDER);
  if (err instanceof TypeError) {
    return new ProviderUnavailable("Couldn't reach the Gemini API.", PROVIDER);
  }
  return err;
}

function finish(res: GenerateContentResponse): FinishReason {
  const reason = res.candidates?.[0]?.finishReason;
  if (res.promptFeedback?.blockReason || (reason && BLOCKED.has(reason))) return "refusal";
  if (reason === GeminiFinish.MAX_TOKENS) return "length";
  if (reason === GeminiFinish.STOP) return "stop";
  return "other";
}

/** Gemini through the official Google Gen AI SDK. */
export function createGeminiAdapter(options: AdapterOptions): LlmAdapter {
  const ai = new GoogleGenAI({
    apiKey: options.apiKey ?? "",
    httpOptions: {
      timeout: options.timeoutMs ?? 120_000,
      ...(options.maxRetries === 0 ? { retryOptions: { attempts: 1 } } : {}),
      ...(options.fetch ? { fetch: options.fetch } : {}),
    },
  });

  async function call(
    req: TextRequest,
    signal: AbortSignal | undefined,
    json?: Record<string, unknown>,
  ): Promise<TextResult> {
    const sampling = cloudModel(PROVIDER, req.model)?.sampling === true;
    try {
      const res = await ai.models.generateContent({
        model: req.model,
        contents: req.messages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        config: {
          ...(req.webSearch ? { tools: [{ googleSearch: {} }] } : {}),
          maxOutputTokens: req.maxOutputTokens ?? DEFAULT_MAX_OUTPUT,
          ...(req.system ? { systemInstruction: req.system } : {}),
          ...(sampling && req.temperature !== undefined ? { temperature: req.temperature } : {}),
          ...(json ? { responseMimeType: "application/json", responseJsonSchema: json } : {}),
          ...(signal ? { abortSignal: signal } : {}),
        },
      });
      const reason = finish(res);
      if (reason === "refusal") throw new RefusalError("Gemini declined.", PROVIDER);
      const usage = res.usageMetadata;
      return {
        ...(req.webSearch
          ? {
              sourceUrls:
                res.candidates?.[0]?.groundingMetadata?.groundingChunks?.flatMap((c) =>
                  c.web?.uri ? [c.web.uri] : [],
                ) ?? [],
            }
          : {}),
        text: res.text ?? "",
        usage: {
          inputTokens: usage?.promptTokenCount ?? 0,
          // Thinking is billed as output.
          outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
        },
        model: res.modelVersion ?? req.model,
        finishReason: reason,
      };
    } catch (err) {
      throw normalise(err);
    }
  }

  async function listModels(signal?: AbortSignal): Promise<ModelInfo[]> {
    try {
      const models: ModelInfo[] = [];
      const pager = await ai.models.list({
        config: { pageSize: 100, ...(signal ? { abortSignal: signal } : {}) },
      });
      for await (const model of pager) {
        const id = model.name?.replace(/^models\//, "");
        if (id && isCloudModelAllowed(PROVIDER, id)) {
          models.push({
            id,
            ...(model.displayName ? { label: model.displayName } : {}),
            ...(model.inputTokenLimit ? { contextLength: model.inputTokenLimit } : {}),
          });
        }
      }
      return models;
    } catch (err) {
      throw normalise(err);
    }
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
