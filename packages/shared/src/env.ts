/**
 * Environment loading and validation for Node processes (API, worker, scripts).
 * Not exported from the package root, so the browser bundle never pulls in `node:fs`.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

/** Walks up from `startDir` to find the repository's `.env` and loads it (if any). */
export function loadRootEnvFile(startDir: string = process.cwd()): string | undefined {
  let dir = startDir;
  for (;;) {
    const candidate = join(dir, ".env");
    if (existsSync(join(dir, "turbo.json"))) {
      if (existsSync(candidate)) {
        process.loadEnvFile(candidate);
        return candidate;
      }
      return undefined;
    }
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

export class EnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join("\n")}`);
    this.name = "EnvError";
  }
}

/** Parses `source` with `schema`, throwing one readable error that lists every problem. */
export function parseEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
): z.infer<S> {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvError(
      result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
    );
  }
  return result.data;
}

const port = z.coerce.number().int().min(1).max(65_535);

/** Settings every Node process shares. */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  ANIMATRIX_MODE: z.enum(["full", "demo"]).default("full"),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  /** Base64 key (32 bytes) that encrypts provider API keys. Without it, keys can't be saved. */
  ANIMATRIX_KEK: z.string().trim().optional().default(""),
  ANIMATRIX_KEK_VERSION: z.coerce.number().int().min(1).default(1),
  /** Older keys that still decrypt during a rotation: "1:base64,2:base64". */
  ANIMATRIX_KEK_PREVIOUS: z.string().trim().optional().default(""),
  /** Where the local runtimes listen. Inside Docker these point at host.docker.internal. */
  OLLAMA_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:11434"),
  LMSTUDIO_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:1234"),
  /** The creator's Qwen3-TTS service (tts-studio). Inside Docker, host.docker.internal:8765. */
  TTS_URL: z.url({ protocol: /^https?$/ }).default("http://127.0.0.1:8765"),
});

export const apiEnvSchema = baseEnvSchema.extend({
  API_PORT: port.default(4000),
  API_HOST: z.string().default("0.0.0.0"),
  WEB_URL: z.url().default("http://localhost:5173"),
  /** Trust the first proxy hop (nginx) for client IPs and the secure flag. */
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});
export type ApiEnv = z.infer<typeof apiEnvSchema>;

export const workerEnvSchema = baseEnvSchema.extend({
  WORKER_ID: z.string().min(1).optional(),
});
export type WorkerEnv = z.infer<typeof workerEnvSchema>;
