import { loadRootEnvFile, parseEnv, workerEnvSchema, type WorkerEnv } from "@animatrix/shared/env";

export function loadConfig(): WorkerEnv {
  if (process.env.NODE_ENV !== "production") loadRootEnvFile(import.meta.dirname);
  return parseEnv(workerEnvSchema, process.env);
}
