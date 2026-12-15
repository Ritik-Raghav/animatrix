import type { Request } from "express";
import { HttpError } from "../../errors";

// An account signed in on this host must never become a remote model endpoint.
export function requireHost(req: Request) {
  const local = ["localhost", "127.0.0.1", "::1", "[::1]", "::ffff:127.0.0.1"];
  const origin = req.get("origin");
  if (
    !local.includes(req.socket.remoteAddress ?? "") ||
    !local.includes(req.hostname) ||
    (origin && (!URL.canParse(origin) || !local.includes(new URL(origin).hostname))) ||
    req.get("sec-fetch-site") === "cross-site"
  ) {
    throw HttpError.notFound("CLI accounts are only available on this computer.");
  }
}
