"use client";

import { useTranslations } from "next-intl";

import type { ErrorCode } from "@/core/errors";

/**
 * The UI-language message for an error code. Typed against the messages, so
 * a code added to ERROR_CODES without an `errors.<code>` message fails the
 * typecheck.
 */
export function useErrorMessage(): (code: ErrorCode) => string {
  const t = useTranslations("errors");
  return (code) => t(code);
}
