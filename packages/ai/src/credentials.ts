import { createAdapter, type AdapterFactory } from "./create-adapter";
import { LLM_REGISTRY } from "./registry";
import { openSecret, secretContext, type Keyring } from "./secrets";
import type { LlmAdapter, LlmProviderId } from "./types";

/** The columns of a stored `ProviderCredential` that building an adapter needs. */
export interface StoredCredential {
  id: string;
  workspaceId: string;
  provider: string;
  baseUrl: string | null;
  ciphertext: Uint8Array<ArrayBuffer> | null;
  iv: Uint8Array<ArrayBuffer> | null;
  authTag: Uint8Array<ArrayBuffer> | null;
  keyVersion: number | null;
}

export interface CredentialDeps {
  keyring: Keyring | null;
  localUrls: { ollama: string; lmstudio: string };
  createAdapter?: AdapterFactory;
  fetch?: typeof fetch;
}

export class CredentialError extends Error {
  override name = "CredentialError";
  constructor(
    readonly reason: "no_kek" | "no_key" | "unknown_provider",
    message: string,
  ) {
    super(message);
  }
}

export const NO_KEK_MESSAGE =
  "The server has no encryption key, so it can't store or use API keys. Set ANIMATRIX_KEK in .env (openssl rand -base64 32) and restart.";

export function isProvider(value: string): value is LlmProviderId {
  return Object.hasOwn(LLM_REGISTRY, value);
}

/** Where a credential's runtime lives: its own base URL, or the server's local default. */
export function baseUrlOf(
  row: Pick<StoredCredential, "provider" | "baseUrl">,
  localUrls: CredentialDeps["localUrls"],
): string | undefined {
  if (row.baseUrl) return row.baseUrl;
  return row.provider === "ollama" || row.provider === "lmstudio"
    ? localUrls[row.provider]
    : undefined;
}

/**
 * Builds the adapter for a stored credential. The key is decrypted here and lives only in this
 * adapter's memory (ARCHITECTURE.md section 7.6).
 */
export function adapterForCredential(row: StoredCredential, deps: CredentialDeps): LlmAdapter {
  if (!isProvider(row.provider)) {
    throw new CredentialError("unknown_provider", `${row.provider} isn't a supported provider.`);
  }
  let apiKey: string | undefined;
  if (LLM_REGISTRY[row.provider].auth === "apiKey") {
    if (!deps.keyring) throw new CredentialError("no_kek", NO_KEK_MESSAGE);
    if (!row.ciphertext || !row.iv || !row.authTag || !row.keyVersion) {
      throw new CredentialError("no_key", "This provider has no key stored. Add the key again.");
    }
    apiKey = openSecret(
      { ciphertext: row.ciphertext, iv: row.iv, authTag: row.authTag, keyVersion: row.keyVersion },
      deps.keyring,
      secretContext(row.workspaceId, row.id),
    );
  }
  const baseUrl = baseUrlOf(row, deps.localUrls);
  return (deps.createAdapter ?? createAdapter)(row.provider, {
    ...(apiKey ? { apiKey } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
  });
}
