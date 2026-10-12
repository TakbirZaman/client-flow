// src/lib/errors.ts
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL";

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const unauthorized = (msg = "Authentication required"): AppError =>
  new AppError("UNAUTHORIZED", msg, 401);
export const forbidden = (
  msg = "You do not have permission to do this",
): AppError => new AppError("FORBIDDEN", msg, 403);
export const notFound = (what: string): AppError =>
  new AppError("NOT_FOUND", `${what} not found`, 404);
export const conflict = (msg: string): AppError =>
  new AppError("CONFLICT", msg, 409);
export const validation = (details: unknown): AppError =>
  new AppError("VALIDATION_ERROR", "Invalid input", 400, details);
