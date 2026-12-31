import { ErrorCodeSchema } from "@/core/schemas/stream";
import type { ErrorCode } from "@/core/errors";

// Downloads a CV PDF from one of the PDF routes (see README: Architecture).
// The routes answer errors with JSON `{ error: code }`, never with raw text.

const FALLBACK_NAME = "CV.pdf";
const REVOKE_DELAY_MS = 10_000;

/** The name of `filename*=UTF-8''…` in a Content-Disposition header. */
export function fileNameOf(disposition: string | null): string | undefined {
  const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? "");
  if (match?.[1] === undefined) return undefined;
  try {
    return decodeURIComponent(match[1].trim());
  } catch {
    return undefined;
  }
}

async function errorCodeOf(response: Response): Promise<ErrorCode> {
  const json: unknown = await response.json().catch(() => undefined);
  const code = ErrorCodeSchema.safeParse(
    (json as { error?: unknown } | undefined)?.error,
  );
  return code.success ? code.data : "unknown";
}

/**
 * Fetches the PDF and saves it through a temporary link to an object URL.
 * Returns null when the file was handed to the browser, or the error code.
 * Throws if the browser refuses the object URL or the link click.
 */
export async function downloadPdf(
  input: string,
  init: RequestInit,
): Promise<ErrorCode | null> {
  let response: Response;
  let blob: Blob;
  try {
    response = await fetch(input, init);
    if (!response.ok) return await errorCodeOf(response);
    blob = await response.blob();
  } catch {
    return "unknown";
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download =
    fileNameOf(response.headers.get("content-disposition")) ?? FALLBACK_NAME;
  link.hidden = true;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Late enough for a slow browser to have read the file.
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
  }
  return null;
}
