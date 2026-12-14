import { randomBytes } from "node:crypto";
import type { RequestHandler } from "express";

export const REQUEST_ID_HEADER = "x-request-id";
/** Incoming IDs are only trusted if they look like IDs (no log injection, bounded length). */
const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;

export const newRequestId = (): string => `req_${randomBytes(12).toString("base64url")}`;

export const requestId = (): RequestHandler => (req, res, next) => {
  const incoming = req.get(REQUEST_ID_HEADER);
  req.requestId = incoming && SAFE_ID.test(incoming) ? incoming : newRequestId();
  res.setHeader(REQUEST_ID_HEADER, req.requestId);
  next();
};
