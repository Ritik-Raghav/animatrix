import { PROBLEM_TYPES, type FieldError, type ProblemType } from "@animatrix/shared";

/** An error with an HTTP status that the error handler turns into RFC 9457 problem details. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly type: ProblemType,
    public readonly title: string,
    public readonly detail?: string,
    public readonly errors?: FieldError[],
  ) {
    super(detail ?? title);
    this.name = "HttpError";
  }

  static notFound(detail?: string) {
    return new HttpError(404, PROBLEM_TYPES.notFound, "Not found", detail);
  }

  static conflict(detail?: string) {
    return new HttpError(409, PROBLEM_TYPES.conflict, "Conflict", detail);
  }

  static validation(errors: FieldError[], detail = "The request is not valid.") {
    return new HttpError(422, PROBLEM_TYPES.validation, "Validation failed", detail, errors);
  }

  static unavailable(detail?: string) {
    return new HttpError(503, PROBLEM_TYPES.unavailable, "Service unavailable", detail);
  }
}
