import { PROBLEM_TYPES } from "@animatrix/shared";
import type { RequestHandler } from "express";
import { sendProblem } from "./problem";

export const notFound = (): RequestHandler => (req, res) => {
  sendProblem(req, res, {
    type: PROBLEM_TYPES.notFound,
    title: "Not found",
    status: 404,
    detail: `No route for ${req.method} ${req.path}.`,
  });
};
