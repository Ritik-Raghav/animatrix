import { problemSchema, type Problem } from "@animatrix/shared";
import type { z } from "zod";

/** An API failure, carrying the RFC 9457 problem details when the server sent them. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly problem: Problem | null,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** True when the API itself couldn't be reached (network error or proxy 502/504). */
  get isUnreachable(): boolean {
    return this.status === 0 || this.status === 502 || this.status === 504;
  }
}

const UNREACHABLE = "Can't reach the Animatrix API. Check that it's running.";

export async function apiGet<S extends z.ZodType>(
  path: string,
  schema: S,
  init: RequestInit = {},
): Promise<z.infer<S>> {
  const res = await send(path, init);
  return schema.parse(await res.json());
}

/** A write. JSON in, and JSON out when a schema is given (204s return undefined). */
export async function apiSend<S extends z.ZodType>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  schema: S | null,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<z.infer<S>> {
  const res = await send(path, {
    method,
    ...(body === undefined
      ? { headers }
      : {
          body: JSON.stringify(body),
          headers: { "Content-Type": "application/json", ...headers },
        }),
  });
  if (!schema || res.status === 204) return undefined as z.infer<S>;
  return schema.parse(await res.json());
}

async function send(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      credentials: "same-origin",
      headers: { Accept: "application/json", ...init.headers },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, null, UNREACHABLE);
  }

  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    const parsed = problemSchema.safeParse(body);
    const problem = parsed.success ? parsed.data : null;
    const message =
      res.status === 502 || res.status === 504
        ? UNREACHABLE
        : (problem?.detail ?? problem?.title ?? `Request failed (${res.status}).`);
    throw new ApiError(res.status, problem, message);
  }
  return res;
}

/** Sends a file as the raw request body (no multipart), for audio and other uploads. */
export async function apiUpload<S extends z.ZodType>(
  path: string,
  file: Blob,
  schema: S,
): Promise<z.infer<S>> {
  const res = await send(path, {
    method: "POST",
    body: file,
    headers: { "Content-Type": file.type || "application/octet-stream" },
  });
  return schema.parse(await res.json());
}
