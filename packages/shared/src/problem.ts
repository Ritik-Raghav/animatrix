import { z } from "zod";

/** Base URI for Animatrix problem types (RFC 9457). */
export const PROBLEM_BASE = "https://animatrix.dev/errors/";

export const PROBLEM_TYPES = {
  validation: "validation",
  notFound: "not-found",
  unauthorised: "unauthorised",
  forbidden: "forbidden",
  conflict: "conflict",
  rateLimited: "rate-limited",
  payloadTooLarge: "payload-too-large",
  unavailable: "unavailable",
  internal: "internal",
} as const;
export type ProblemType = (typeof PROBLEM_TYPES)[keyof typeof PROBLEM_TYPES];

export const fieldErrorSchema = z.object({
  path: z.string(),
  message: z.string(),
});
export type FieldError = z.infer<typeof fieldErrorSchema>;

/** RFC 9457 problem details, as returned by every API error. */
export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  requestId: z.string().optional(),
  errors: z.array(fieldErrorSchema).optional(),
});
export type Problem = z.infer<typeof problemSchema>;

export const problemTypeUri = (type: ProblemType): string => `${PROBLEM_BASE}${type}`;
