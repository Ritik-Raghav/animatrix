import { AiError, AuthError, ProviderUnavailable, RateLimitError } from "@animatrix/ai";
import {
  ElevenLabsClient,
  ElevenLabsError,
  ElevenLabsTimeoutError,
} from "@elevenlabs/elevenlabs-js";
import type { VoiceInfo } from "@animatrix/shared";
import OpenAI from "openai";
import { durationOf, parseWav, toWav48kMono } from "../audio";
import { ELEVENLABS_MODEL, OPENAI_TTS_MODEL } from "../registry";
import type { SynthesisRequest, TtsAdapter, TtsAdapterOptions } from "../types";

class VoiceNotFound extends AiError {
  readonly code = "model_not_found";
  readonly fallback = false;
}

class BadRequest extends AiError {
  readonly code = "bad_request";
  readonly fallback = false;
}

/** Maps an HTTP status from a cloud voice API to the shared error types. */
function fromStatus(label: string, status: number | undefined, message: string): Error {
  if (status === 401 || status === 403) return new AuthError(`${label} rejected this key.`);
  if (status === 429) return new RateLimitError(`${label} is rate limiting this key.`);
  if (status === 404) return new VoiceNotFound(`${label} doesn't have that voice.`);
  if (status && status >= 400 && status < 500) return new BadRequest(`${label}: ${message}`);
  return new ProviderUnavailable(`${label} isn't answering right now. Try again shortly.`);
}

async function streamToBuffer(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function finish(pcm: Buffer, model: string, signal?: AbortSignal) {
  // Both APIs send 24 kHz 16-bit mono PCM on every plan; resample to 48 kHz.
  const wav = await toWav48kMono(
    { kind: "pcm16", bytes: pcm, sampleRate: 24_000 },
    signal ? { signal } : {},
  );
  return { wav, durationSec: durationOf(parseWav(wav)), model };
}

/** ElevenLabs: the creator's voice library, including cloned voices. */
export function elevenLabsAdapter(options: TtsAdapterOptions = {}): TtsAdapter {
  const client = new ElevenLabsClient({
    apiKey: options.apiKey,
    maxRetries: 0,
    timeoutInSeconds: 60,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  const wrap = (err: unknown): never => {
    if (err instanceof ElevenLabsTimeoutError)
      throw new ProviderUnavailable("ElevenLabs didn't answer in time.");
    if (err instanceof ElevenLabsError) throw fromStatus("ElevenLabs", err.statusCode, err.message);
    throw err;
  };
  async function listVoices(signal?: AbortSignal): Promise<VoiceInfo[]> {
    try {
      const res = await client.voices.search(
        { pageSize: 100 },
        signal ? { abortSignal: signal } : {},
      );
      return res.voices.map((v) => ({
        id: v.voiceId,
        name: v.name ?? v.voiceId,
        description:
          v.description ??
          Object.values(v.labels ?? {})
            .filter(Boolean)
            .join(", "),
        category: v.category ?? null,
      }));
    } catch (err) {
      return wrap(err);
    }
  }
  return {
    provider: "elevenlabs",
    async testConnection(signal) {
      const started = performance.now();
      const voices = await listVoices(signal);
      return { latencyMs: Math.round(performance.now() - started), voices: voices.length };
    },
    listVoices,
    async synthesize({ text, voiceId, settings, signal }: SynthesisRequest) {
      try {
        const stream = await client.textToSpeech.convert(
          voiceId,
          {
            text,
            modelId: ELEVENLABS_MODEL,
            outputFormat: "pcm_24000",
            seed: settings.seed,
            voiceSettings: { speed: settings.speed },
          },
          signal ? { abortSignal: signal } : {},
        );
        return await finish(await streamToBuffer(stream), ELEVENLABS_MODEL, signal);
      } catch (err) {
        return wrap(err);
      }
    },
  };
}

/** The built-in OpenAI voices. OpenAI has no voice listing endpoint, so they're fixed here. */
export const OPENAI_VOICES = [
  "alloy",
  "ash",
  "ballad",
  "cedar",
  "coral",
  "echo",
  "fable",
  "marin",
  "nova",
  "onyx",
  "sage",
  "shimmer",
  "verse",
] as const;

/** OpenAI TTS: preset voices that follow a style instruction. No seed, so no repeatability. */
export function openAiTtsAdapter(options: TtsAdapterOptions = {}): TtsAdapter {
  const client = new OpenAI({
    apiKey: options.apiKey ?? "",
    maxRetries: 0,
    timeout: 60_000,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  const wrap = (err: unknown): never => {
    if (err instanceof OpenAI.APIConnectionTimeoutError)
      throw new ProviderUnavailable("OpenAI didn't answer in time.");
    if (err instanceof OpenAI.APIConnectionError)
      throw new ProviderUnavailable("OpenAI isn't reachable from this computer.");
    if (err instanceof OpenAI.APIError)
      throw fromStatus("OpenAI", err.status as number | undefined, err.message);
    throw err;
  };
  const voices: VoiceInfo[] = OPENAI_VOICES.map((id) => ({
    id,
    name: id[0]!.toUpperCase() + id.slice(1),
    description: "",
    category: "premade",
  }));
  return {
    provider: "openaiTts",
    async testConnection(signal) {
      const started = performance.now();
      try {
        // Proves the key works and can use the speech model, without generating audio.
        await client.models.retrieve(OPENAI_TTS_MODEL, signal ? { signal } : {});
      } catch (err) {
        return wrap(err);
      }
      return { latencyMs: Math.round(performance.now() - started), voices: voices.length };
    },
    listVoices: () => Promise.resolve(voices),
    async synthesize({ text, voiceId, settings, signal }: SynthesisRequest) {
      try {
        const res = await client.audio.speech.create(
          {
            model: OPENAI_TTS_MODEL,
            voice: voiceId,
            input: text,
            response_format: "pcm",
            speed: settings.speed,
            ...(settings.style ? { instructions: settings.style } : {}),
          },
          signal ? { signal } : {},
        );
        return await finish(Buffer.from(await res.arrayBuffer()), OPENAI_TTS_MODEL, signal);
      } catch (err) {
        return wrap(err);
      }
    },
  };
}
