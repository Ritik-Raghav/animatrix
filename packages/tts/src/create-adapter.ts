import { CredentialError, NO_KEK_MESSAGE, type StoredCredential } from "@animatrix/ai";
import { openSecret, secretContext, type Keyring } from "@animatrix/ai/secrets";
import type { TtsProviderId } from "@animatrix/shared";
import { elevenLabsAdapter, openAiTtsAdapter } from "./adapters/cloud";
import { qwenLocalAdapter } from "./adapters/qwen-local";
import { isTtsProvider, TTS_REGISTRY } from "./registry";
import type { TtsAdapter, TtsAdapterFactory, TtsAdapterOptions } from "./types";

export const createTtsAdapter: TtsAdapterFactory = (
  provider: TtsProviderId,
  options: TtsAdapterOptions = {},
): TtsAdapter => {
  switch (provider) {
    case "qwenLocal":
      return qwenLocalAdapter(options);
    case "elevenlabs":
      return elevenLabsAdapter(options);
    case "openaiTts":
      return openAiTtsAdapter(options);
  }
};

export interface TtsCredentialDeps {
  keyring: Keyring | null;
  /** Where the creator's TTS service listens (TTS_URL). */
  ttsUrl: string;
  createTtsAdapter?: TtsAdapterFactory;
  fetch?: typeof fetch;
  /** Starts the local voice server when it isn't answering. */
  ensureVoiceServer?: () => Promise<void>;
}

/** Builds the adapter for a stored voice credential, decrypting its key in memory only. */
export function ttsAdapterForCredential(
  row: StoredCredential,
  deps: TtsCredentialDeps,
): TtsAdapter {
  if (!isTtsProvider(row.provider))
    throw new CredentialError("unknown_provider", `Unknown voice provider "${row.provider}".`);
  const entry = TTS_REGISTRY[row.provider];
  const options: TtsAdapterOptions = deps.fetch ? { fetch: deps.fetch } : {};
  if (entry.kind === "local") {
    options.baseUrl = row.baseUrl ?? deps.ttsUrl;
    if (deps.ensureVoiceServer) options.ensureServer = deps.ensureVoiceServer;
  }
  if (entry.auth === "apiKey") {
    if (!deps.keyring) throw new CredentialError("no_kek", NO_KEK_MESSAGE);
    if (!row.ciphertext || !row.iv || !row.authTag || !row.keyVersion)
      throw new CredentialError("no_key", `${entry.label} has no stored key. Add it again.`);
    options.apiKey = openSecret(
      { ciphertext: row.ciphertext, iv: row.iv, authTag: row.authTag, keyVersion: row.keyVersion },
      deps.keyring,
      secretContext(row.workspaceId, row.id),
    );
  }
  return (deps.createTtsAdapter ?? createTtsAdapter)(row.provider, options);
}
