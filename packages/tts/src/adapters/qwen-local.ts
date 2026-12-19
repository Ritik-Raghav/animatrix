import { AiError, ProviderUnavailable } from "@animatrix/ai";
import type { VoiceInfo } from "@animatrix/shared";
import { z } from "zod";
import { durationOf, parseWav, toWav48kMono } from "../audio";
import type { SynthesisRequest, TtsAdapter, TtsAdapterOptions } from "../types";

export const DEFAULT_TTS_URL = "http://127.0.0.1:8765";
export const START_TTS_HINT =
  "Start TTS service: install the local voice in AI providers → Voice (it then starts by itself), or start your own, then check again.";

class BadRequest extends AiError {
  readonly code = "bad_request";
  readonly fallback = false;
}

const statusSchema = z.object({
  state: z.string(),
  error: z.string().nullable().optional(),
  model: z.string().optional(),
});
const voicesSchema = z.object({
  voices: z.array(
    z.object({
      id: z.string(),
      name: z.string().optional(),
      description: z.string().optional(),
      accent: z.string().optional(),
      gender: z.string().optional(),
      language: z.string().optional(),
    }),
  ),
});
const jobSchema = z.object({
  id: z.string(),
  status: z.enum(["queued", "running", "done", "error", "cancelled"]),
  error: z.string().nullable().optional(),
  result: z.object({ id: z.string() }).nullable().optional(),
});

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason as Error);
      },
      { once: true },
    );
  });

/**
 * The creator's own Qwen3-TTS service (tts-studio). Its jobs are asynchronous: start one,
 * poll it, then fetch the WAV. Same text, voice and seed give the same audio (F05-T02).
 */
export function qwenLocalAdapter(options: TtsAdapterOptions = {}): TtsAdapter {
  const base = (options.baseUrl ?? DEFAULT_TTS_URL).replace(/\/+$/, "");
  const fetcher = options.fetch ?? fetch;

  let started = false;
  async function call(
    path: string,
    init: RequestInit & { timeoutMs?: number } = {},
  ): Promise<Response> {
    const { timeoutMs = 10_000, signal, ...rest } = init;
    const timeout = AbortSignal.timeout(timeoutMs);
    let res: Response;
    try {
      res = await fetcher(`${base}${path}`, {
        ...rest,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      // Not running: start the installed voice server once, then ask again.
      if (options.ensureServer && !started && !timeout.aborted) {
        started = true;
        await options.ensureServer();
        return call(path, init);
      }
      throw new ProviderUnavailable(
        `The TTS service ${timeout.aborted ? "didn't answer in time" : "isn't running"} at ${base}.`,
        undefined,
        START_TTS_HINT,
      );
    }
    if (res.status === 503) {
      const detail = ((await res.json().catch(() => ({}))) as { detail?: string }).detail;
      throw new ProviderUnavailable(
        detail ?? "The TTS service is still loading its model.",
        undefined,
        "Wait for the model to load, then check again.",
      );
    }
    if (res.status === 400 || res.status === 404 || res.status === 422) {
      const detail = ((await res.json().catch(() => ({}))) as { detail?: unknown }).detail;
      throw new BadRequest(
        typeof detail === "string" ? detail : "The TTS service rejected the request.",
      );
    }
    if (!res.ok)
      throw new ProviderUnavailable(`The TTS service answered with an error (${res.status}).`);
    return res;
  }

  async function listVoices(signal?: AbortSignal): Promise<VoiceInfo[]> {
    const body = voicesSchema.parse(await (await call("/api/voices", { signal })).json());
    return body.voices.map((v) => ({
      id: v.id,
      name: v.name ?? v.id,
      description: v.description || [v.gender, v.accent || v.language].filter(Boolean).join(", "),
      category: v.language ?? null,
    }));
  }

  return {
    provider: "qwenLocal",
    async testConnection(signal) {
      const started = performance.now();
      const status = statusSchema.parse(await (await call("/api/status", { signal })).json());
      if (status.state === "error")
        throw new ProviderUnavailable(
          `The TTS model failed to load: ${status.error ?? "unknown error"}.`,
          undefined,
          START_TTS_HINT,
        );
      if (status.state !== "ready")
        throw new ProviderUnavailable(
          "The TTS service is still loading its model.",
          undefined,
          "Wait for the model to load, then check again.",
        );
      const voices = await listVoices(signal);
      return { latencyMs: Math.round(performance.now() - started), voices: voices.length };
    },
    listVoices,
    async synthesize({ text, voiceId, settings, signal }: SynthesisRequest) {
      const job = jobSchema.parse(
        await (
          await call("/api/generate", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              text,
              speaker: voiceId,
              language: "auto",
              instruct: settings.style,
              seed: settings.seed,
            }),
            signal,
          })
        ).json(),
      );
      let state = job;
      try {
        while (state.status === "queued" || state.status === "running") {
          await sleep(400, signal);
          state = jobSchema.parse(await (await call(`/api/jobs/${job.id}`, { signal })).json());
        }
      } catch (err) {
        if (signal?.aborted)
          await call(`/api/jobs/${job.id}/cancel`, { method: "POST" }).catch(() => undefined);
        throw err;
      }
      if (state.status !== "done" || !state.result)
        throw new ProviderUnavailable(state.error ?? "The TTS service stopped before finishing.");
      const res = await call(`/api/audio/${state.result.id}?format=wav`, {
        signal,
        timeoutMs: 30_000,
      });
      const wav = await toWav48kMono(
        { kind: "file", bytes: Buffer.from(await res.arrayBuffer()) },
        { tempo: settings.speed, ...(signal ? { signal } : {}) },
      );
      return { wav, durationSec: durationOf(parseWav(wav)), model: "Qwen3-TTS" };
    },
  };
}
