import { PROBLEM_TYPES } from "@animatrix/shared";
import type { ErrorRequestHandler } from "express";
import type { Logger } from "pino";
import { ZodError } from "zod";
import { HttpError } from "../errors";
import { sendProblem } from "./problem";

interface BodyParserError extends Error {
  type?: string;
  status?: number;
}

const isBodyParserError = (err: unknown): err is BodyParserError =>
  err instanceof Error && typeof (err as BodyParserError).type === "string";

/**
 * Turns every error into RFC 9457 problem details. Unknown errors become a generic 500:
 * their message is logged, never sent to the client.
 */
export const errorHandler =
  (logger: Logger): ErrorRequestHandler =>
  (err: unknown, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    if (err instanceof HttpError) {
      sendProblem(req, res, {
        type: err.type,
        title: err.title,
        status: err.status,
        ...(err.detail ? { detail: err.detail } : {}),
        ...(err.errors ? { errors: err.errors } : {}),
      });
      return;
    }

    if (err instanceof ZodError) {
      sendProblem(req, res, {
        type: PROBLEM_TYPES.validation,
        title: "Validation failed",
        status: 422,
        detail: "The request is not valid.",
        errors: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
      return;
    }

    if (isBodyParserError(err)) {
      if (err.type === "entity.too.large") {
        sendProblem(req, res, {
          type: PROBLEM_TYPES.payloadTooLarge,
          title: "Payload too large",
          status: 413,
          detail: "The request body is larger than this endpoint accepts.",
        });
        return;
      }
      if (err.type === "entity.parse.failed") {
        sendProblem(req, res, {
          type: PROBLEM_TYPES.validation,
          title: "Malformed JSON",
          status: 400,
          detail: "The request body is not valid JSON.",
        });
        return;
      }
    }

    logger.error({ err, requestId: req.requestId }, "unhandled error");
    sendProblem(req, res, {
      type: PROBLEM_TYPES.internal,
      title: "Something went wrong",
      status: 500,
      detail: "An unexpected error occurred. It has been logged.",
    });
  };
