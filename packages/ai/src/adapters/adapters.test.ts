import { pitchSetSchema, type PitchSet } from "@animatrix/shared";
import { describe, expect, it } from "vitest";
import { createAdapter } from "../create-adapter";
import {
  AuthError,
  ModelNotFound,
  ProviderUnavailable,
  RateLimitError,
  RefusalError,
  SchemaError,
} from "../errors";
import { fakeFetch } from "../test/fake-fetch";

const PITCHES: PitchSet = {
  pitches: [
    {
      title: "The Sun Shouldn't Be Shining",
      hook: "By the rules of ordinary physics, the Sun shouldn't be shining.",
      journey: ["Gravity squeezes", "Protons repel", "Quantum tunnelling"],
      surprises: ["Most protons wait billions of years"],
      reveal: "The Sun shines because particles cheat.",
      progress: "A thermometer falling towards the core",
      ending: "Sunlight is a quantum accident you can feel.",
      why: "A paradox about something everyone sees.",
      factNotes: "Say the core is about fifteen million degrees.",
    },
  ],
};
const request = {
  model: "",
  system: "You pitch science videos.",
  messages: [{ role: "user" as const, content: "Why does the Sun shine?" }],
  maxOutputTokens: 4000,
};
const quiet = { maxRetries: 0 };

describe("Anthropic adapter (F04-T01, F04-T02)", () => {
  const reply = (text: string, extra: object = {}) => ({
    json: {
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-opus-5-5",
      content: [{ type: "text", text }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 120, output_tokens: 340 },
      ...extra,
    },
  });

  it("sends structured output, the refusal fallback and the key, and parses the result", async () => {
    const { fetch, calls } = fakeFetch(reply(JSON.stringify(PITCHES)));
    const adapter = createAdapter("anthropic", { apiKey: "sk-ant-test", fetch, ...quiet });
    const result = await adapter.generateStructured(
      { ...request, model: "claude-opus-5-5" },
      pitchSetSchema,
    );
    expect(result.data).toEqual(PITCHES);
    expect(result.usage).toEqual({ inputTokens: 120, outputTokens: 340 });
    const [call] = calls;
    expect(call!.url).toMatch(/\/v1\/messages$/);
    expect(call!.headers.get("authorization")).toBe("Bearer sk-ant-test");
    expect(call!.headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(call!.body).toMatchObject({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      system: "You pitch science videos.",
      fallbacks: "default",
      output_config: { format: { type: "json_schema" } },
    });
    expect(call!.body).not.toHaveProperty("temperature");
  });

  it("leaves the fallback off for models that don't take it", async () => {
    const { fetch, calls } = fakeFetch(reply("Hello"));
    const adapter = createAdapter("anthropic", { apiKey: "k", fetch, ...quiet });
    await adapter.generateText({ ...request, model: "claude-haiku-5-5" });
    expect(calls[0]!.body).not.toHaveProperty("fallbacks");
  });

  it("turns a refusal into RefusalError", async () => {
    const { fetch } = fakeFetch(reply("", { stop_reason: "refusal", content: [] }));
    const adapter = createAdapter("anthropic", { apiKey: "k", fetch, ...quiet });
    await expect(
      adapter.generateText({ ...request, model: "claude-opus-5-5" }),
    ).rejects.toBeInstanceOf(RefusalError);
  });

  it("normalises 401 and 429 (F04-T04)", async () => {
    const error = (status: number, headers: Record<string, string> = {}) => ({
      status,
      headers,
      json: { type: "error", error: { type: "x", message: "nope" } },
    });
    const { fetch } = fakeFetch(error(401), error(429, { "retry-after": "12" }));
    const adapter = createAdapter("anthropic", { apiKey: "k", fetch, ...quiet });
    const model = { ...request, model: "claude-opus-5-5" };
    await expect(adapter.generateText(model)).rejects.toBeInstanceOf(AuthError);
    const limited = await adapter.generateText(model).catch((e: unknown) => e);
    expect(limited).toBeInstanceOf(RateLimitError);
    expect((limited as RateLimitError).retryAfterMs).toBe(12_000);
  });

  it("lists only allowlisted models", async () => {
    const { fetch } = fakeFetch({
      json: {
        data: [
          {
            id: "claude-opus-5-5",
            type: "model",
            display_name: "Claude Opus 5.5",
            created_at: "2026-01-01T00:00:00Z",
            max_input_tokens: 1_000_000,
          },
          {
            id: "claude-2-1",
            type: "model",
            display_name: "Old",
            created_at: "2023-01-01T00:00:00Z",
          },
        ],
        has_more: false,
        first_id: null,
        last_id: null,
      },
    });
    const adapter = createAdapter("anthropic", { apiKey: "k", fetch, ...quiet });
    const report = await adapter.testConnection();
    expect(report.models.map((m) => m.id)).toEqual(["claude-opus-5-5"]);
    expect(report.latencyMs).toBeGreaterThanOrEqual(0);
  });
});

describe("OpenAI adapter (F04-T01, F04-T02)", () => {
  const response = (content: object[], extra: object = {}) => ({
    json: {
      id: "resp_1",
      object: "response",
      created_at: 1,
      status: "completed",
      model: "gpt-6.2-sol",
      output: [{ type: "message", id: "m1", role: "assistant", status: "completed", content }],
      usage: { input_tokens: 90, output_tokens: 210, total_tokens: 300 },
      ...extra,
    },
  });

  it("uses the Responses API with a json_schema text format", async () => {
    const { fetch, calls } = fakeFetch(
      response([{ type: "output_text", text: JSON.stringify(PITCHES), annotations: [] }]),
    );
    const adapter = createAdapter("openai", { apiKey: "sk-test", fetch, ...quiet });
    const result = await adapter.generateStructured(
      { ...request, model: "gpt-6.2-sol" },
      pitchSetSchema,
    );
    expect(result.data).toEqual(PITCHES);
    expect(result.usage).toEqual({ inputTokens: 90, outputTokens: 210 });
    expect(calls[0]!.url).toMatch(/\/v1\/responses$/);
    expect(calls[0]!.headers.get("authorization")).toBe("Bearer sk-test");
    expect(calls[0]!.body).toMatchObject({
      model: "gpt-6.2-sol",
      instructions: "You pitch science videos.",
      max_output_tokens: 4000,
      text: { format: { type: "json_schema", name: "result" } },
    });
  });

  it("turns a refusal part into RefusalError", async () => {
    const { fetch } = fakeFetch(response([{ type: "refusal", refusal: "Can't help" }]));
    const adapter = createAdapter("openai", { apiKey: "k", fetch, ...quiet });
    await expect(
      adapter.generateStructured({ ...request, model: "gpt-6.2-sol" }, pitchSetSchema),
    ).rejects.toBeInstanceOf(RefusalError);
  });

  it("maps 404 to ModelNotFound and 503 to ProviderUnavailable (F04-T04)", async () => {
    const body = { error: { message: "x", type: "x" } };
    const { fetch } = fakeFetch({ status: 404, json: body }, { status: 503, json: body });
    const adapter = createAdapter("openai", { apiKey: "k", fetch, ...quiet });
    const model = { ...request, model: "gpt-6.2-sol" };
    await expect(adapter.generateText(model)).rejects.toBeInstanceOf(ModelNotFound);
    await expect(adapter.generateText(model)).rejects.toBeInstanceOf(ProviderUnavailable);
  });
});

describe("Gemini adapter (F04-T01, F04-T02)", () => {
  const candidate = (text: string, finishReason = "STOP") => ({
    json: {
      candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason }],
      usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 100, thoughtsTokenCount: 25 },
      modelVersion: "gemini-4-hydrogen",
    },
  });

  it("F09-T04: takes web sources from Gemini grounding metadata only", async () => {
    const reply = candidate("https://example.com/invented");
    Object.assign(reply.json.candidates[0]!, {
      groundingMetadata: { groundingChunks: [{ web: { uri: "https://example.com/real" } }] },
    });
    const { fetch, calls } = fakeFetch(reply);
    const adapter = createAdapter("gemini", { apiKey: "test", fetch, ...quiet });
    const result = await adapter.generateText({
      ...request,
      model: "gemini-4-hydrogen",
      webSearch: true,
    });
    expect(result.sourceUrls).toEqual(["https://example.com/real"]);
    expect(calls[0]?.body).toMatchObject({ tools: [{ googleSearch: {} }] });
  });
  it("asks for JSON with a schema and counts thinking as output", async () => {
    const { fetch, calls } = fakeFetch(candidate(JSON.stringify(PITCHES)));
    const adapter = createAdapter("gemini", { apiKey: "g-test", fetch, ...quiet });
    const result = await adapter.generateStructured(
      { ...request, model: "gemini-4-hydrogen" },
      pitchSetSchema,
    );
    expect(result.data).toEqual(PITCHES);
    expect(result.usage).toEqual({ inputTokens: 50, outputTokens: 125 });
    expect(calls[0]!.url).toContain("models/gemini-4-hydrogen:generateContent");
    expect(calls[0]!.headers.get("x-goog-api-key")).toBe("g-test");
    expect(calls[0]!.body).toMatchObject({
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 4000 },
      systemInstruction: { parts: [{ text: "You pitch science videos." }] },
    });
  });

  it("repairs once when the first answer misses the schema, then gives a SchemaError", async () => {
    const { fetch, calls } = fakeFetch(
      candidate('{"pitches": [{"title": 1}]}'),
      candidate(JSON.stringify(PITCHES)),
    );
    const adapter = createAdapter("gemini", { apiKey: "k", fetch, ...quiet });
    const repaired = await adapter.generateStructured(
      { ...request, model: "gemini-4-hydrogen" },
      pitchSetSchema,
    );
    expect(repaired.repaired).toBe(true);
    expect(repaired.usage.inputTokens).toBe(100);
    const followUp = (calls[1]!.body as { contents: { parts: { text: string }[] }[] }).contents.at(
      -1,
    )!;
    expect(followUp.parts[0]!.text).toMatch(/didn't match the schema/);

    const bad = fakeFetch(candidate("not json"), candidate("still not json"));
    const broken = createAdapter("gemini", { apiKey: "k", fetch: bad.fetch, ...quiet });
    await expect(
      broken.generateStructured({ ...request, model: "gemini-4-hydrogen" }, pitchSetSchema),
    ).rejects.toBeInstanceOf(SchemaError);
  });

  it("treats a safety stop as a refusal", async () => {
    const { fetch } = fakeFetch(candidate("", "SAFETY"));
    const adapter = createAdapter("gemini", { apiKey: "k", fetch, ...quiet });
    await expect(
      adapter.generateText({ ...request, model: "gemini-4-hydrogen" }),
    ).rejects.toBeInstanceOf(RefusalError);
  });
});

describe("Ollama adapter (F04-T01, F04-T14)", () => {
  const tags = {
    models: [
      {
        name: "qwen3:8b",
        size: 5_200_000_000,
        details: { family: "qwen3", parameter_size: "8.2B", quantization_level: "Q4_K_M" },
      },
      {
        name: "nomic-embed-text:latest",
        size: 274_000_000,
        details: { family: "nomic-bert", parameter_size: "137M" },
      },
      {
        name: "llama3.2:3b",
        size: 2_000_000_000,
        details: { family: "llama", parameter_size: "3.2B" },
      },
    ],
  };

  it("lists chat models with their size, hides embedding models and reports the version", async () => {
    const { fetch, calls } = fakeFetch({ json: tags }, { json: { version: "0.13.4" } });
    const adapter = createAdapter("ollama", { baseUrl: "http://localhost:11434/", fetch });
    const report = await adapter.testConnection();
    expect(report.version).toBe("0.13.4");
    expect(report.models).toEqual([
      { id: "qwen3:8b", paramsB: 8.2, quantization: "Q4_K_M", sizeBytes: 5_200_000_000 },
      { id: "llama3.2:3b", paramsB: 3.2, sizeBytes: 2_000_000_000 },
    ]);
    expect(calls.map((c) => new URL(c.url).pathname).sort()).toEqual(["/api/tags", "/api/version"]);
  });

  it("sends the schema in format and reads token counts", async () => {
    const { fetch, calls } = fakeFetch({
      json: {
        model: "qwen3:8b",
        message: { role: "assistant", content: JSON.stringify(PITCHES) },
        done_reason: "stop",
        prompt_eval_count: 80,
        eval_count: 400,
      },
    });
    const adapter = createAdapter("ollama", { fetch });
    const result = await adapter.generateStructured(
      { ...request, model: "qwen3:8b" },
      pitchSetSchema,
    );
    expect(result.data).toEqual(PITCHES);
    expect(result.usage).toEqual({ inputTokens: 80, outputTokens: 400 });
    expect(calls[0]!.body).toMatchObject({
      model: "qwen3:8b",
      stream: false,
      messages: [{ role: "system" }, { role: "user", content: "Why does the Sun shine?" }],
      format: { type: "object" },
      options: { num_ctx: 8192, num_predict: 4000 },
    });
  });

  it("explains how to start Ollama when it isn't running (F04-T08)", async () => {
    const { fetch } = fakeFetch({ error: new TypeError("fetch failed") });
    const adapter = createAdapter("ollama", { fetch });
    const err = await adapter.listModels().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderUnavailable);
    expect((err as ProviderUnavailable).message).toMatch(
      /isn't running at http:\/\/localhost:11434/,
    );
    expect((err as ProviderUnavailable).hint).toMatch(/ollama serve/);
  });

  it("maps a missing model to ModelNotFound", async () => {
    const { fetch } = fakeFetch({ status: 404, json: { error: "model 'x' not found" } });
    const adapter = createAdapter("ollama", { fetch });
    await expect(adapter.generateText({ ...request, model: "x" })).rejects.toBeInstanceOf(
      ModelNotFound,
    );
  });
});

describe("LM Studio adapter (F04-T01, F04-T14)", () => {
  it("reads the native list and keeps only language models", async () => {
    const { fetch } = fakeFetch({
      json: {
        models: [
          {
            type: "llm",
            key: "google/gemma-4-12b",
            display_name: "Gemma 4 12B",
            params_string: "12B",
            quantization: { name: "Q4_K_M" },
            size_bytes: 7e9,
            max_context_length: 131072,
          },
          { type: "embedding", key: "text-embedding-nomic", size_bytes: 8e7 },
        ],
      },
    });
    const adapter = createAdapter("lmstudio", { baseUrl: "http://localhost:1234/v1", fetch });
    const models = await adapter.listModels();
    expect(models).toEqual([
      {
        id: "google/gemma-4-12b",
        label: "Gemma 4 12B",
        paramsB: 12,
        quantization: "Q4_K_M",
        sizeBytes: 7e9,
        contextLength: 131072,
      },
    ]);
  });

  it("falls back to the OpenAI-compatible list on older versions", async () => {
    const { fetch, calls } = fakeFetch(
      { status: 404, json: { error: "Unexpected endpoint" } },
      { json: { data: [{ id: "mistral-7b-instruct" }, { id: "text-embedding-3" }] } },
    );
    const adapter = createAdapter("lmstudio", { fetch });
    expect(await adapter.listModels()).toEqual([{ id: "mistral-7b-instruct" }]);
    expect(new URL(calls[1]!.url).pathname).toBe("/v1/models");
  });

  it("uses a json_schema response format", async () => {
    const { fetch, calls } = fakeFetch({
      json: {
        model: "mistral-7b-instruct",
        choices: [{ message: { content: JSON.stringify(PITCHES) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 70, completion_tokens: 300 },
      },
    });
    const adapter = createAdapter("lmstudio", { fetch });
    const result = await adapter.generateStructured(
      { ...request, model: "mistral-7b-instruct" },
      pitchSetSchema,
    );
    expect(result.data).toEqual(PITCHES);
    expect(calls[0]!.body).toMatchObject({
      response_format: { type: "json_schema", json_schema: { name: "result", strict: true } },
      max_tokens: 4000,
    });
  });
});
