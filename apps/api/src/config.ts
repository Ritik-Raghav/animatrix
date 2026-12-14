import { apiEnvSchema, loadRootEnvFile, parseEnv, type ApiEnv } from "@animatrix/shared/env";

/** Loads `.env` from the repository root (in development) and validates the environment. */
export function loadConfig(): ApiEnv {
  if (process.env.NODE_ENV !== "production") loadRootEnvFile(import.meta.dirname);
  return parseEnv(apiEnvSchema, process.env);
}
