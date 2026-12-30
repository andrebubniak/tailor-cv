import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import { AppError, type ErrorCode } from "@/core/errors";

/**
 * The error code for anything a Claude call can throw. Typed SDK errors are
 * checked most-specific-first; raw error text never leaves the server.
 */
export function mapAiError(e: unknown): ErrorCode {
  if (e instanceof AppError) return e.code;
  if (e instanceof Anthropic.AuthenticationError) return "api_key_invalid";
  if (e instanceof Anthropic.RateLimitError) return "rate_limited";
  // Includes APIConnectionTimeoutError.
  if (e instanceof Anthropic.APIConnectionError) return "connection";
  return "unknown";
}

/** `e` itself when it is an AppError; otherwise a new one with the mapped code. */
export function toAppError(e: unknown): AppError {
  return e instanceof AppError ? e : new AppError(mapAiError(e));
}
