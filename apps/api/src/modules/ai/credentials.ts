import {
  adapterForCredential,
  CredentialError,
  type CredentialDeps,
  type LlmAdapter,
  type StoredCredential,
} from "@animatrix/ai";
import { SecretError } from "@animatrix/ai/secrets";
import type { ProviderCredential } from "@animatrix/db";
import type { LlmProviderId, ProviderView } from "@animatrix/shared";
import { HttpError } from "../../errors";

export function toView(row: ProviderCredential): ProviderView {
  return {
    id: row.id,
    provider: row.provider as LlmProviderId,
    label: row.label,
    keyHint: row.keyHint,
    baseUrl: row.baseUrl,
    status: row.status,
    statusDetail: row.statusDetail,
    lastTestedAt: row.lastTestedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The shared adapter builder, with its failures turned into problem responses. */
export function adapterFor(row: StoredCredential, deps: CredentialDeps): LlmAdapter {
  try {
    return adapterForCredential(row, deps);
  } catch (err) {
    if (err instanceof CredentialError) {
      throw err.reason === "no_kek"
        ? HttpError.unavailable(err.message)
        : HttpError.conflict(err.message);
    }
    if (err instanceof SecretError) {
      throw HttpError.conflict(`${err.message} Add the key again.`);
    }
    throw err;
  }
}
