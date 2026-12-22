import type { ErrorRequestHandler } from "express";

const errors = {
  INVALID_INPUT: [400, "Invalid request."],
  INVALID_CREDENTIALS: [401, "Invalid email or password."],
  UNAUTHENTICATED: [401, "A valid bearer token is required."],
  FORBIDDEN: [403, "Access denied."],
  NOT_FOUND: [404, "Resource not found."],
  PUBLICATION_CONFLICT: [409, "Problem already published."],
  INVALID_PROBLEM: [
    400,
    "Provide a title and matching single-line examples for Echo.",
  ],
  UNSUPPORTED_FIXTURE: [422, "Unsupported demo fixture."],
  RATE_LIMITED: [429, "Too many login attempts."],
  CAPACITY_REACHED: [429, "Execution capacity reached."],
  INTERNAL_ERROR: [500, "Internal server error."],
  SERVICE_UNAVAILABLE: [503, "Service unavailable."],
  EXECUTION_TIMEOUT: [504, "Execution deadline exceeded."],
} as const;

export class ApiError extends Error {
  constructor(readonly code: keyof typeof errors) {
    super(errors[code][1]);
  }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const code = err instanceof ApiError ? err.code : "INTERNAL_ERROR";
  const [status, message] = errors[code];
  if (code === "UNAUTHENTICATED") res.set("WWW-Authenticate", "Bearer");
  res.status(status).json({ error: { code, message } });
};
