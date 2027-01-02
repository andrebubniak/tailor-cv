import "server-only";

import { AppError, errorName, type ErrorCode } from "@/core/errors";

// Streaming responses of the two Claude routes (see README: Architecture): one
// JSON event per line. Errors end the stream with a code, never with raw text.

type ErrorEvent = { type: "error"; code: ErrorCode; violations?: string[] };

/** `${code} at ${path}` for each check violation; the detail text stays here. */
function violationLines(details: unknown): string[] | undefined {
  if (!Array.isArray(details)) return undefined;
  const lines = details.flatMap((item: unknown) => {
    const { code, path } = (item ?? {}) as { code?: unknown; path?: unknown };
    return typeof code === "string" && typeof path === "string"
      ? [`${code} at ${path}`]
      : [];
  });
  return lines.length > 0 ? lines : undefined;
}

function errorEvent(error: unknown): ErrorEvent {
  if (error instanceof AppError) {
    const violations =
      error.code === "check_failed" ? violationLines(error.details) : undefined;
    return {
      type: "error",
      code: error.code,
      ...(violations && { violations }),
    };
  }
  console.error(`Unexpected error in a streaming route (${errorName(error)})`);
  return { type: "error", code: "unknown" };
}

/**
 * An `application/x-ndjson` response fed by `run`. A thrown AppError ends the
 * stream with `{type:"error",code}`; anything else becomes `unknown` and is
 * logged here. Once `request.signal` aborts, nothing more is written and the
 * body closes without an error line.
 */
export function ndjsonResponse<E extends object>(
  run: (send: (event: E) => void, signal: AbortSignal) => Promise<void>,
  request: Request,
): Response {
  const { signal } = request;
  const encoder = new TextEncoder();
  let closed = false;

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const close = () => {
        if (closed) return;
        closed = true;
        controller.close();
      };
      const write = (event: object) => {
        if (closed || signal.aborted) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      signal.addEventListener("abort", close, { once: true });
      void run(write, signal)
        .catch((error: unknown) => {
          if (!signal.aborted) write(errorEvent(error));
        })
        .finally(() => {
          signal.removeEventListener("abort", close);
          close();
        });
    },
    cancel() {
      // The reader went away; later events have nowhere to go.
      closed = true;
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store",
    },
  });
}
