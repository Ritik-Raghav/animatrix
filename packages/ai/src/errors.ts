import type { LlmProviderId } from "./types";

/**
 * Every provider failure becomes one of these, so retry and fallback logic never looks at
 * provider-specific codes (F04-T04).
 */
export type AiErrorCode =
  | "auth"
  | "rate_limited"
  | "unavailable"
  | "model_not_found"
  | "context_too_long"
  | "schema"
  | "refusal"
  | "bad_request";

export abstract class AiError extends Error {
  abstract readonly code: AiErrorCode;
  /** Whether the next model in a fallback chain should be tried. */
  abstract readonly fallback: boolean;
  constructor(
    message: string,
    readonly provider?: LlmProviderId,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class AuthError extends AiError {
  readonly code = "auth";
  readonly fallback = false;
}

export class RateLimitError extends AiError {
  readonly code = "rate_limited";
  readonly fallback = true;
  constructor(
    message: string,
    provider?: LlmProviderId,
    /** From the provider's `retry-after` header, when it sent one. */
    readonly retryAfterMs?: number,
  ) {
    super(message, provider);
  }
}

export class ProviderUnavailable extends AiError {
  readonly code = "unavailable";
  readonly fallback = true;
  constructor(
    message: string,
    provider?: LlmProviderId,
    /** A plain fix the creator can try, for local runtimes that aren't running. */
    readonly hint?: string,
  ) {
    super(message, provider);
  }
}

export class ModelNotFound extends AiError {
  readonly code = "model_not_found";
  readonly fallback = true;
}

export class ContextTooLong extends AiError {
  readonly code = "context_too_long";
  readonly fallback = true;
}

export class SchemaError extends AiError {
  readonly code = "schema";
  readonly fallback = false;
  constructor(
    message: string,
    provider?: LlmProviderId,
    readonly issues: string[] = [],
  ) {
    super(message, provider);
  }
}

export class RefusalError extends AiError {
  readonly code = "refusal";
  readonly fallback = true;
}

export class BadRequest extends AiError {
  readonly code = "bad_request";
  readonly fallback = false;
}

/** Parses a `retry-after` header (seconds or an HTTP date) into milliseconds. */
export function parseRetryAfter(value: string | null | undefined, now = Date.now()) {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

const CONTEXT = /context|too long|too many tokens|maximum.*tokens|token limit/i;

/** Maps an HTTP status from any provider to the shared error types. */
export function errorFromStatus(
  status: number | undefined,
  message: string,
  provider: LlmProviderId,
  retryAfter?: string | null,
): AiError {
  if (status === 401 || status === 403) return new AuthError(message, provider);
  if (status === 429) return new RateLimitError(message, provider, parseRetryAfter(retryAfter));
  if (status === 404) return new ModelNotFound(message, provider);
  if (status === 413 || ((status === 400 || status === 422) && CONTEXT.test(message))) {
    return new ContextTooLong(message, provider);
  }
  if (status === 400 || status === 422) return new BadRequest(message, provider);
  return new ProviderUnavailable(message, provider);
}

export function isAiError(err: unknown): err is AiError {
  return err instanceof AiError;
}
