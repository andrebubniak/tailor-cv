export const ERROR_CODES = [
  "invalid_input",
  "invalid_file_type",
  "file_too_large",
  "api_key_missing",
  "api_key_invalid",
  "rate_limited",
  "connection",
  "cut_off",
  "refused",
  "check_failed",
  "ai_invalid",
  "profile_missing",
  "profile_changed",
  "not_found",
  "unknown",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/**
 * What to log about an unexpected error: its name, or the type of a thrown
 * value that is not an Error. Never the error itself: a message can quote the
 * CV or profile it was given.
 */
export const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : typeof error;

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details?: unknown,
  ) {
    super(code);
    this.name = "AppError";
  }
}
