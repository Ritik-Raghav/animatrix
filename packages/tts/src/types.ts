import type { TtsProviderId, VoiceInfo, VoiceSettings } from "@animatrix/shared";

export interface SynthesisRequest {
  text: string;
  voiceId: string;
  settings: VoiceSettings;
  signal?: AbortSignal;
}

export interface SynthesisResult {
  /** 48 kHz mono 16-bit WAV, whatever the provider sent (F05-T01). */
  wav: Buffer;
  durationSec: number;
  model: string;
}

export interface TtsConnectionReport {
  latencyMs: number;
  voices: number;
}

/** One interface per capability: everything provider-specific stays in its adapter. */
export interface TtsAdapter {
  readonly provider: TtsProviderId;
  testConnection(signal?: AbortSignal): Promise<TtsConnectionReport>;
  listVoices(signal?: AbortSignal): Promise<VoiceInfo[]>;
  synthesize(request: SynthesisRequest): Promise<SynthesisResult>;
}

export interface TtsAdapterOptions {
  apiKey?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Local voice: start the voice server when it isn't answering (runtime.ts). */
  ensureServer?: () => Promise<void>;
}

export type TtsAdapterFactory = (
  provider: TtsProviderId,
  options?: TtsAdapterOptions,
) => TtsAdapter;
