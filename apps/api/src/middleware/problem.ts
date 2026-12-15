import { problemTypeUri, type Problem, type ProblemType } from "@animatrix/shared";
import type { Request, Response } from "express";

export function sendProblem(
  req: Request,
  res: Response,
  init: Omit<Problem, "type" | "requestId" | "instance"> & { type: ProblemType },
): void {
  const body: Problem = {
    ...init,
    type: problemTypeUri(init.type),
    instance: req.originalUrl.split("?", 1)[0] ?? req.path,
    requestId: req.requestId,
  };
  res.status(init.status).type("application/problem+json").json(body);
}
