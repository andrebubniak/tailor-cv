"use client";

import { useCallback, useEffect, useRef } from "react";
import type { z } from "zod";

import type { ErrorCode } from "@/core/errors";

// Client side of the two streaming routes (see README: Architecture): one
// JSON event per line, each checked against the route's event schema.

/** A line of the stream that is not JSON or that the schema rejects. */
export class NdjsonParseError extends Error {
  constructor(readonly line: string) {
    super("Invalid NDJSON line");
    this.name = "NdjsonParseError";
  }
}

function parseLine<T>(line: string, schema: z.ZodType<T>): T | undefined {
  // Also drops the "\r" of a "\r\n" line end.
  const text = line.trim();
  if (text === "") return undefined;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new NdjsonParseError(text);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new NdjsonParseError(text);
  return parsed.data;
}

/**
 * Reads `body` to its end and calls `onEvent` for each line, in order.
 * Bytes are decoded as a stream, so a character split across chunks stays
 * whole. Blank lines are skipped; a last line without "\n" still counts, but
 * a cut-off one throws, as does any line the schema rejects. On a throw the
 * body is cancelled.
 */
export async function readNdjson<T>(
  body: ReadableStream<Uint8Array>,
  schema: z.ZodType<T>,
  onEvent: (event: T) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const flushLines = () => {
    let newline = buffer.indexOf("\n");
    while (newline !== -1) {
      const event = parseLine(buffer.slice(0, newline), schema);
      buffer = buffer.slice(newline + 1);
      if (event !== undefined) onEvent(event);
      newline = buffer.indexOf("\n");
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      flushLines();
    }
    buffer += decoder.decode();
    flushLines();
    const last = parseLine(buffer, schema);
    if (last !== undefined) onEvent(last);
  } catch (error) {
    // Stops the body (and so the server) instead of leaving it streaming.
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export type NdjsonOutcome =
  | { status: "done" }
  // Aborted by a newer request, by abort() or by unmounting. Not an error:
  // nothing should be shown for it.
  | { status: "aborted" }
  // The request failed before or while streaming: the file could not be
  // read, the local server did not answer, or the body was not valid NDJSON.
  // Always `unknown`; `connection` means the server could not reach
  // Anthropic, and only arrives as an event.
  | { status: "error"; code: Extract<ErrorCode, "unknown"> };

const NDJSON_TYPE = "application/x-ndjson";

/**
 * fetch + readNdjson with one AbortController per request. Starting a request
 * aborts the one still running, and unmounting aborts the last one.
 */
export function useNdjsonRequest() {
  const controllerRef = useRef<AbortController | null>(null);

  const abort = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  useEffect(() => abort, [abort]);

  const run = useCallback(
    async <T>(
      input: string,
      init: Omit<RequestInit, "signal">,
      schema: z.ZodType<T>,
      onEvent: (event: T) => void,
    ): Promise<NdjsonOutcome> => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const { signal } = controller;

      const fail = (): NdjsonOutcome => {
        if (signal.aborted) return { status: "aborted" };
        // Tells the server to stop: nothing more from it will be used.
        controller.abort();
        return { status: "error", code: "unknown" };
      };

      try {
        const response = await fetch(input, { ...init, signal });
        const isNdjson = (response.headers.get("content-type") ?? "")
          .toLowerCase()
          .startsWith(NDJSON_TYPE);
        if (!isNdjson || response.body === null) return fail();
        await readNdjson(response.body, schema, (event) => {
          if (!signal.aborted) onEvent(event);
        });
        return signal.aborted ? { status: "aborted" } : { status: "done" };
      } catch {
        return fail();
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
    [],
  );

  return { run, abort };
}
