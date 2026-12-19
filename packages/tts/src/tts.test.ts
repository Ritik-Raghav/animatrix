import { ProviderUnavailable } from "@animatrix/ai";
import { describe, expect, it } from "vitest";
import { encodeWav, parseWav } from "./audio";
import { createTtsAdapter } from "./create-adapter";
import { START_TTS_HINT } from "./adapters/qwen-local";
import { applyPronunciations } from "./pronunciation";
import {
  ClipTooShort,
  integratedLoudness,
  measureClip,
  measureProfile,
  medianPitch,
  spectralTilt,
} from "./profile";

const SETTINGS = { speed: 1, style: "steady, full speaking voice", seed: 7 };

/** One second of a 220 Hz tone as 16-bit PCM. */
function tonePcm(rate: number, seconds = 1, hz = 220, channels = 1): Buffer {
  const frames = Math.round(rate * seconds);
  const buf = Buffer.alloc(frames * channels * 2);
  for (let i = 0; i < frames; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 0.3 * 32767);
    for (let c = 0; c < channels; c++) buf.writeInt16LE(v, (i * channels + c) * 2);
  }
  return buf;
}

const urlOf = (input: string | URL | Request) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

function expect48kMono(wav: Buffer, seconds: number) {
  const info = parseWav(wav);
  expect(info).toMatchObject({ sampleRate: 48_000, channels: 1, bitsPerSample: 16 });
  expect(info.data.length / 2 / 48_000).toBeCloseTo(seconds, 1);
}

describe("F05-T01: every adapter returns 48 kHz mono WAV", () => {
  it("Qwen3-TTS: a 24 kHz WAV from the TTS service, with speed applied", async () => {
    const calls: { url: string; body?: unknown }[] = [];
    const fetcher = (input: string | URL | Request, init?: RequestInit) => {
      const url = urlOf(input);
      calls.push({ url, body: init?.body ? JSON.parse(init.body as string) : undefined });
      const json = (body: unknown) => Promise.resolve(Response.json(body));
      if (url.endsWith("/api/generate")) return json({ id: "job1", status: "queued" });
      if (url.endsWith("/api/jobs/job1"))
        return json({ id: "job1", status: "done", result: { id: "gen1" } });
      if (url.includes("/api/audio/gen1"))
        return Promise.resolve(new Response(encodeWav(tonePcm(24_000), 24_000)));
      return Promise.resolve(new Response("not found", { status: 404 }));
    };
    const adapter = createTtsAdapter("qwenLocal", { baseUrl: "http://tts.test", fetch: fetcher });
    const normal = await adapter.synthesize({
      text: "Hello",
      voiceId: "aiden",
      settings: SETTINGS,
    });
    expect48kMono(normal.wav, 1);
    expect(calls[0]).toEqual({
      url: "http://tts.test/api/generate",
      body: {
        text: "Hello",
        speaker: "aiden",
        language: "auto",
        instruct: "steady, full speaking voice",
        seed: 7,
      },
    });
    const faster = await adapter.synthesize({
      text: "Hello",
      voiceId: "aiden",
      settings: { ...SETTINGS, speed: 1.25 },
    });
    expect48kMono(faster.wav, 0.8);
  });

  it("ElevenLabs: 24 kHz PCM, with the seed and speed sent", async () => {
    let request: { url: string; body: Record<string, unknown> } | null = null;
    const fetcher = (input: string | URL | Request, init?: RequestInit) => {
      request = {
        url: urlOf(input),
        body: JSON.parse(init?.body as string) as Record<string, unknown>,
      };
      return Promise.resolve(new Response(tonePcm(24_000, 2)));
    };
    const adapter = createTtsAdapter("elevenlabs", { apiKey: "xi-test-key", fetch: fetcher });
    const out = await adapter.synthesize({
      text: "Hello",
      voiceId: "voice123",
      settings: SETTINGS,
    });
    expect48kMono(out.wav, 2);
    expect(request!.url).toMatch(/\/v1\/text-to-speech\/voice123\?.*output_format=pcm_24000/);
    expect(request!.body).toMatchObject({
      text: "Hello",
      model_id: "eleven_multilingual_v2",
      seed: 7,
      voice_settings: { speed: 1 },
    });
  });

  it("OpenAI TTS: 24 kHz PCM, with the style as instructions", async () => {
    let body: Record<string, unknown> = {};
    const fetcher = (input: string | URL | Request, init?: RequestInit) => {
      expect(urlOf(input)).toMatch(/\/audio\/speech$/);
      body = JSON.parse(init?.body as string) as Record<string, unknown>;
      return Promise.resolve(new Response(tonePcm(24_000, 1.5)));
    };
    const adapter = createTtsAdapter("openaiTts", { apiKey: "sk-test", fetch: fetcher });
    const out = await adapter.synthesize({ text: "Hello", voiceId: "marin", settings: SETTINGS });
    expect48kMono(out.wav, 1.5);
    expect(body).toMatchObject({
      model: "gpt-4o-mini-tts",
      voice: "marin",
      response_format: "pcm",
      instructions: "steady, full speaking voice",
    });
  });
});

describe("F05-T03: the local TTS service is down", () => {
  it("says so, with a Start TTS service hint", async () => {
    const adapter = createTtsAdapter("qwenLocal", {
      baseUrl: "http://127.0.0.1:9",
      fetch: () => Promise.reject(new TypeError("fetch failed")),
    });
    const err = await adapter.testConnection().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderUnavailable);
    expect(err).toMatchObject({
      message: "The TTS service isn't running at http://127.0.0.1:9.",
      hint: START_TTS_HINT,
    });
    expect(START_TTS_HINT).toMatch(/^Start TTS service/);
  });

  it("starts the installed voice server once, then asks again", async () => {
    let up = false,
      starts = 0;
    const adapter = createTtsAdapter("qwenLocal", {
      baseUrl: "http://127.0.0.1:9",
      fetch: (input) => {
        if (!up) return Promise.reject(new TypeError("fetch failed"));
        return Promise.resolve(
          (input instanceof Request ? input.url : input.toString()).endsWith("/api/status")
            ? Response.json({ state: "ready" })
            : Response.json({ voices: [{ id: "aiden", name: "Aiden" }] }),
        );
      },
      ensureServer: () => {
        starts++;
        up = true;
        return Promise.resolve();
      },
    });
    await expect(adapter.testConnection()).resolves.toMatchObject({ voices: 1 });
    expect(starts).toBe(1);
    // A server that won't start: one attempt, then the usual error.
    const down = createTtsAdapter("qwenLocal", {
      baseUrl: "http://127.0.0.1:9",
      fetch: () => Promise.reject(new TypeError("fetch failed")),
      ensureServer: () => {
        starts++;
        return Promise.resolve();
      },
    });
    await expect(down.testConnection()).rejects.toThrow(/isn't running/);
    expect(starts).toBe(2);
  });

  it("reports a model that is still loading", async () => {
    const adapter = createTtsAdapter("qwenLocal", {
      fetch: () => Promise.resolve(Response.json({ state: "loading" })),
    });
    await expect(adapter.testConnection()).rejects.toThrow(/still loading/);
  });
});

describe("F05-T04: the pronunciation dictionary", () => {
  const dictionary = [
    { word: "pole", spoken: "pohl" },
    { word: "Olbers", spoken: "OL-bers" },
    { word: "black hole", spoken: "black hohl" },
    { word: "hole", spoken: "HOLE" },
  ];

  it("replaces whole words only, ignoring case", () => {
    expect(applyPronunciations("The pole, the polar cap and the Pole.", dictionary)).toBe(
      "The pohl, the polar cap and the pohl.",
    );
    expect(applyPronunciations("Olbers' paradox", dictionary)).toBe("Olbers' paradox");
    expect(applyPronunciations("Ask Olbers.", dictionary)).toBe("Ask OL-bers.");
    expect(applyPronunciations("poles and tadpole", dictionary)).toBe("poles and tadpole");
  });

  it("prefers the longer phrase", () => {
    expect(applyPronunciations("A black  hole is a hole.", dictionary)).toBe(
      "A black hohl is a HOLE.",
    );
  });

  it("leaves text alone with an empty dictionary", () => {
    expect(applyPronunciations("pole", [])).toBe("pole");
  });
});

/** A seeded generator, so noise tests are repeatable. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32 - 0.5;
  };
}

describe("F05-T05: voice profile measurement", () => {
  const rate = 48_000;

  it("measures loudness per BS.1770: a -20 dBFS 1 kHz sine reads -23 LUFS", () => {
    const x = Float32Array.from(
      { length: rate * 6 },
      (_, i) => 0.1 * Math.sin((2 * Math.PI * 1000 * i) / rate),
    );
    expect(integratedLoudness(x)).toBeCloseTo(-23.0, 1);
  });

  it("finds the fundamental of a voice-like harmonic tone", () => {
    const f0 = 140;
    const x = Float32Array.from({ length: rate * 6 }, (_, i) => {
      let v = 0;
      for (let h = 1; h <= 8; h++) v += Math.sin((2 * Math.PI * f0 * h * i) / rate) / h;
      return 0.2 * v;
    });
    expect(medianPitch(x)).toBeGreaterThan(f0 - 2);
    expect(medianPitch(x)).toBeLessThan(f0 + 2);
  });

  it("reads flat noise as flat and darker noise as tilted down", () => {
    const white = rng(1);
    const flat = Float32Array.from({ length: rate * 6 }, () => white() * 0.5);
    expect(Math.abs(spectralTilt(flat))).toBeLessThan(1);
    const noise = rng(2);
    let y = 0;
    const brown = Float32Array.from({ length: rate * 6 }, () => (y = 0.999 * y + noise() * 0.05));
    expect(spectralTilt(brown)).toBeLessThan(-4.5);
    expect(spectralTilt(brown)).toBeGreaterThan(-7.5);
  });

  it("rejects a clip under 5 seconds", () => {
    expect(() => measureProfile(new Float32Array(rate * 4))).toThrow(ClipTooShort);
  });

  it("decodes any format first: a 44.1 kHz stereo WAV", async () => {
    const wav = encodeWav(tonePcm(44_100, 6, 180, 2), 44_100, 2);
    const profile = await measureClip(wav);
    expect(profile.durationSec).toBeCloseTo(6, 1);
    expect(profile.medianPitchHz).toBeCloseTo(180, -1);
  });
});
