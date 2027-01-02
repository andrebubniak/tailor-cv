import "server-only";

import { AppError, errorName, type ErrorCode } from "@/core/errors";

// Errors of the non-streaming routes (the PDF downloads): a status and
// `{ error: code }`, never raw text.

const STATUS: Partial<Record<ErrorCode, number>> = {
  invalid_input: 400,
  not_found: 404,
  profile_missing: 404,
  profile_changed: 409,
};

export function jsonError(code: ErrorCode): Response {
  return Response.json(
    { error: code },
    { status: STATUS[code] ?? 500, headers: { "Cache-Control": "no-store" } },
  );
}

/** The response for anything a route threw; unexpected errors are logged here. */
export function errorResponse(error: unknown, route: string): Response {
  if (error instanceof AppError) return jsonError(error.code);
  console.error(`Unexpected error in ${route} (${errorName(error)})`);
  return jsonError("unknown");
}
