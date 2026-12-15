import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Provider keys are sealed with AES-256-GCM under a key-encryption key (KEK) from the
 * environment, never the database (ARCHITECTURE.md section 7.6). Each sealed value records the
 * KEK version, so keys can be rotated while older rows still open.
 */
export interface Keyring {
  current: { version: number; key: Buffer };
  /** Older KEKs that can still decrypt, by version. */
  previous: ReadonlyMap<number, Buffer>;
}

export interface SealedSecret {
  ciphertext: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  authTag: Uint8Array<ArrayBuffer>;
  keyVersion: number;
}

export class SecretError extends Error {
  override name = "SecretError";
}

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

/** Decodes a base64 KEK and checks it is exactly 32 bytes. */
export function parseKek(base64: string): Buffer {
  const key = Buffer.from(base64.trim(), "base64");
  if (key.length !== 32) {
    throw new SecretError(`The encryption key must be 32 bytes of base64 (got ${key.length}).`);
  }
  return key;
}

/**
 * Builds the keyring from `ANIMATRIX_KEK`, `ANIMATRIX_KEK_VERSION` and the optional
 * `ANIMATRIX_KEK_PREVIOUS` ("1:base64,2:base64").
 */
export function createKeyring(kek: string, version = 1, previous = ""): Keyring {
  const older = new Map<number, Buffer>();
  for (const entry of previous.split(",").filter(Boolean)) {
    const [v, value] = entry.split(":", 2);
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || !value) {
      throw new SecretError("ANIMATRIX_KEK_PREVIOUS must look like 1:base64,2:base64.");
    }
    older.set(n, parseKek(value));
  }
  return { current: { version, key: parseKek(kek) }, previous: older };
}

const bytes = (buffer: Buffer) => new Uint8Array(buffer);

/**
 * Encrypts `plain`. `context` (for example the workspace and provider) is bound as associated
 * data, so a sealed key copied to another row won't open there.
 */
export function sealSecret(plain: string, keyring: Keyring, context: string): SealedSecret {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, keyring.current.key, iv);
  cipher.setAAD(Buffer.from(context));
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return {
    ciphertext: bytes(ciphertext),
    iv: bytes(iv),
    authTag: bytes(cipher.getAuthTag()),
    keyVersion: keyring.current.version,
  };
}

export function openSecret(sealed: SealedSecret, keyring: Keyring, context: string): string {
  const key =
    sealed.keyVersion === keyring.current.version
      ? keyring.current.key
      : keyring.previous.get(sealed.keyVersion);
  if (!key) throw new SecretError(`No encryption key with version ${sealed.keyVersion}.`);
  try {
    const decipher = createDecipheriv(ALGORITHM, key, sealed.iv);
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(sealed.authTag);
    return Buffer.concat([decipher.update(sealed.ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new SecretError("A stored key could not be decrypted. It may have been tampered with.");
  }
}

/** Re-seals a secret under the current KEK (key rotation, F04-T12). */
export function resealSecret(sealed: SealedSecret, keyring: Keyring, context: string) {
  return sealSecret(openSecret(sealed, keyring, context), keyring, context);
}

/** The last four characters, the only part of a key that is ever shown again. */
export function keyHint(key: string): string {
  return key.trim().slice(-4);
}

/** The associated data a provider key is bound to: its workspace and its own row. */
export const secretContext = (workspaceId: string, credentialId: string) =>
  `animatrix:${workspaceId}:${credentialId}`;

/** The keyring from validated environment settings, or null when no KEK is configured. */
export function keyringFromEnv(env: {
  ANIMATRIX_KEK: string;
  ANIMATRIX_KEK_VERSION: number;
  ANIMATRIX_KEK_PREVIOUS: string;
}): Keyring | null {
  if (!env.ANIMATRIX_KEK) return null;
  return createKeyring(env.ANIMATRIX_KEK, env.ANIMATRIX_KEK_VERSION, env.ANIMATRIX_KEK_PREVIOUS);
}
