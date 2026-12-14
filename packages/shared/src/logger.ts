import { pino, type Logger } from "pino";

/** Paths that must never reach the logs (F04-T05). Shared by every Node service. */
export const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  "*.password",
  "*.passwordHash",
  "*.apiKey",
  "*.token",
  "*.secret",
];

export interface LoggerOptions {
  level: string;
  pretty?: boolean;
  service: string;
}

export function createLogger({ level, pretty = false, service }: LoggerOptions): Logger {
  return pino({
    level,
    base: { service },
    redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...(pretty
      ? { transport: { target: "pino-pretty", options: { colorize: true, singleLine: true } } }
      : {}),
  });
}

export type { Logger };
