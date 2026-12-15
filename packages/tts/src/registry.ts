import type { TtsProviderId, TtsRegistry } from "@animatrix/shared";

interface TtsEntry {
  label: string;
  kind: "local" | "cloud";
  auth: "apiKey" | "none";
  setupUrl: string;
  supports: { style: boolean; seed: boolean };
}

/**
 * The voice providers Animatrix can use (F05). Qwen3-TTS runs in the creator's own TTS
 * service; the others are paid APIs on the creator's account.
 */
export const TTS_REGISTRY: Record<TtsProviderId, TtsEntry> = {
  qwenLocal: {
    label: "Qwen3-TTS",
    kind: "local",
    auth: "none",
    setupUrl: "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice",
    supports: { style: true, seed: true },
  },
  elevenlabs: {
    label: "ElevenLabs",
    kind: "cloud",
    auth: "apiKey",
    setupUrl: "https://elevenlabs.io/app/settings/api-keys",
    supports: { style: false, seed: true },
  },
  openaiTts: {
    label: "OpenAI TTS",
    kind: "cloud",
    auth: "apiKey",
    setupUrl: "https://platform.openai.com/api-keys",
    supports: { style: true, seed: false },
  },
};

export const ELEVENLABS_MODEL = "eleven_multilingual_v2";
export const OPENAI_TTS_MODEL = "gpt-4o-mini-tts";

export function publicTtsRegistry(): TtsRegistry {
  return {
    providers: (Object.keys(TTS_REGISTRY) as TtsProviderId[]).map((id) => ({
      id,
      ...TTS_REGISTRY[id],
    })),
  };
}

export function isTtsProvider(value: string): value is TtsProviderId {
  return Object.hasOwn(TTS_REGISTRY, value);
}
