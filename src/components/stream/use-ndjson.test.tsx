import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { AnalyzeEventSchema, type AnalyzeEvent } from "@/core/schemas/stream";

import { NdjsonParseError, readNdjson, useNdjsonRequest } from "./use-ndjson";

const encoder = new TextEncoder();

/** A body that delivers exactly these byte chunks, in order. */
function bodyOf(...chunks: (string | Uint8Array)[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(
          typeof chunk === "string" ? encoder.encode(chunk) : chunk,
        );
      }
      controller.close();
    },
  });
}

const progress = (step: number, values?: Record<string, string | number>) =>
  JSON.stringify({
    type: "progress",
    step,
    total: 5,
    id: "experience",
    ...(values && { values }),
  });

async function collect(body: ReadableStream<Uint8Array>) {
  const events: AnalyzeEvent[] = [];
  await readNdjson(body, AnalyzeEventSchema, (event) => events.push(event));
  return events;
}

describe("readNdjson", () => {
  it("decodes a multibyte character split across two chunks", async () => {
    const bytes = encoder.encode(`${progress(2, { title: "Programação" })}\n`);
    // "ç" is two bytes in UTF-8; cut between them.
    const cut = bytes.indexOf(0xc3) + 1;
    expect(cut).toBeGreaterThan(0);

    const events = await collect(
      bodyOf(bytes.subarray(0, cut), bytes.subarray(cut)),
    );

    expect(events).toEqual([
      {
        type: "progress",
        step: 2,
        total: 5,
        id: "experience",
        values: { title: "Programação" },
      },
    ]);
  });

  it("calls back once per event when one chunk holds two", async () => {
    const onEvent = vi.fn();
    await readNdjson(
      bodyOf(`${progress(1)}\n${progress(2)}\n`),
      AnalyzeEventSchema,
      onEvent,
    );

    expect(onEvent).toHaveBeenCalledTimes(2);
    expect(onEvent.mock.calls.map(([event]) => event.step)).toEqual([1, 2]);
  });

  it("joins a line split across chunks", async () => {
    const line = progress(3);
    const events = await collect(
      bodyOf(line.slice(0, 10), line.slice(10), "\n"),
    );
    expect(events).toHaveLength(1);
  });

  it("ignores blank lines and accepts CRLF", async () => {
    const events = await collect(
      bodyOf(`\n${progress(1)}\r\n\r\n  \n${progress(2)}\r\n`),
    );
    expect(events.map((event) => event.type)).toEqual(["progress", "progress"]);
  });

  it("reads a complete last line that has no newline", async () => {
    const events = await collect(
      bodyOf(
        `${progress(1)}\n`,
        JSON.stringify({ type: "error", code: "unknown" }),
      ),
    );
    expect(events.at(-1)).toEqual({ type: "error", code: "unknown" });
  });

  it("throws on a cut-off last line", async () => {
    await expect(
      collect(bodyOf(`${progress(1)}\n{"type":"pro`)),
    ).rejects.toBeInstanceOf(NdjsonParseError);
  });

  it("throws on a line that is not JSON", async () => {
    await expect(collect(bodyOf("not json\n"))).rejects.toBeInstanceOf(
      NdjsonParseError,
    );
  });

  it("throws on a line the schema rejects", async () => {
    await expect(
      collect(bodyOf(`${JSON.stringify({ type: "progress", step: 0 })}\n`)),
    ).rejects.toBeInstanceOf(NdjsonParseError);
  });

  it("validates with any schema", async () => {
    const onEvent = vi.fn();
    await readNdjson(
      bodyOf('{"n":1}\n{"n":2}\n'),
      z.object({ n: z.int() }),
      onEvent,
    );
    expect(onEvent.mock.calls).toEqual([[{ n: 1 }], [{ n: 2 }]]);
  });
});

function ndjsonResponse(...chunks: string[]) {
  return new Response(bodyOf(...chunks), {
    headers: { "Content-Type": "application/x-ndjson" },
  });
}

/** A fetch whose response never ends until its signal aborts. */
function hangingFetch() {
  const signals: AbortSignal[] = [];
  const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal ?? undefined;
    if (signal) signals.push(signal);
    return new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener("abort", () =>
        reject(new DOMException("Aborted", "AbortError")),
      );
    });
  });
  return { fetchMock, signals };
}

describe("useNdjsonRequest", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("passes each event on and resolves done", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ndjsonResponse(`${progress(1)}\n${progress(2)}\n`)),
    );
    const { result } = renderHook(() => useNdjsonRequest());
    const onEvent = vi.fn();

    let outcome;
    await act(async () => {
      outcome = await result.current.run(
        "/api/x",
        { method: "POST" },
        AnalyzeEventSchema,
        onEvent,
      );
    });

    expect(outcome).toEqual({ status: "done" });
    expect(onEvent).toHaveBeenCalledTimes(2);
  });

  // `connection` is for the server's own "can't reach Anthropic" event; a
  // failure between this page and the local app is not that.
  it("turns a fetch or read failure into unknown", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const { result } = renderHook(() => useNdjsonRequest());

    const outcome = await result.current.run(
      "/api/x",
      {},
      AnalyzeEventSchema,
      vi.fn(),
    );
    expect(outcome).toEqual({ status: "error", code: "unknown" });
  });

  it("turns a body that fails mid-read into unknown", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(`${progress(1)}\n`));
            controller.error(new TypeError("network error"));
          },
        });
        return new Response(body, {
          headers: { "Content-Type": "application/x-ndjson" },
        });
      }),
    );
    const { result } = renderHook(() => useNdjsonRequest());

    const outcome = await result.current.run(
      "/api/x",
      {},
      AnalyzeEventSchema,
      vi.fn(),
    );
    expect(outcome).toEqual({ status: "error", code: "unknown" });
  });

  it("turns a non-OK response that is not NDJSON into unknown and aborts it", async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        signal = init?.signal ?? undefined;
        return new Response("<html>Server error</html>", {
          status: 500,
          headers: { "Content-Type": "text/html" },
        });
      }),
    );
    const { result } = renderHook(() => useNdjsonRequest());

    const outcome = await result.current.run(
      "/api/x",
      {},
      AnalyzeEventSchema,
      vi.fn(),
    );
    expect(outcome).toEqual({ status: "error", code: "unknown" });
    expect(signal?.aborted).toBe(true);
  });

  it("reads the events of a non-OK NDJSON response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            `${JSON.stringify({ type: "error", code: "rate_limited" })}\n`,
            {
              status: 429,
              headers: { "Content-Type": "application/x-ndjson" },
            },
          ),
      ),
    );
    const { result } = renderHook(() => useNdjsonRequest());
    const onEvent = vi.fn();

    const outcome = await result.current.run(
      "/api/x",
      {},
      AnalyzeEventSchema,
      onEvent,
    );
    expect(outcome).toEqual({ status: "done" });
    expect(onEvent).toHaveBeenCalledWith({
      type: "error",
      code: "rate_limited",
    });
  });

  it("turns an invalid line into unknown and stops the stream", async () => {
    let signal: AbortSignal | undefined;
    const cancel = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        signal = init?.signal ?? undefined;
        // Still open after the bad line: the server would keep going.
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode("nope\n"));
          },
          cancel,
        });
        return new Response(body, {
          headers: { "Content-Type": "application/x-ndjson" },
        });
      }),
    );
    const { result } = renderHook(() => useNdjsonRequest());

    const outcome = await result.current.run(
      "/api/x",
      {},
      AnalyzeEventSchema,
      vi.fn(),
    );
    expect(outcome).toEqual({ status: "error", code: "unknown" });
    expect(signal?.aborted).toBe(true);
    expect(cancel).toHaveBeenCalled();
  });

  it("aborts the running request when a new one starts", async () => {
    const { fetchMock, signals } = hangingFetch();
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useNdjsonRequest());

    const first = result.current.run("/api/x", {}, AnalyzeEventSchema, vi.fn());
    void result.current.run("/api/x", {}, AnalyzeEventSchema, vi.fn());

    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
    // An abort is not an error.
    await expect(first).resolves.toEqual({ status: "aborted" });
  });

  it("aborts on unmount", async () => {
    const { fetchMock, signals } = hangingFetch();
    vi.stubGlobal("fetch", fetchMock);
    const { result, unmount } = renderHook(() => useNdjsonRequest());

    const running = result.current.run(
      "/api/x",
      {},
      AnalyzeEventSchema,
      vi.fn(),
    );
    unmount();

    expect(signals[0]?.aborted).toBe(true);
    await expect(running).resolves.toEqual({ status: "aborted" });
  });

  it("stops calling back once aborted", async () => {
    let push: ((chunk: string) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            push = (chunk) => controller.enqueue(encoder.encode(chunk));
            init?.signal?.addEventListener("abort", () =>
              controller.error(new DOMException("Aborted", "AbortError")),
            );
          },
        });
        return new Response(body, {
          headers: { "Content-Type": "application/x-ndjson" },
        });
      }),
    );
    const { result } = renderHook(() => useNdjsonRequest());
    const onEvent = vi.fn();

    const running = result.current.run(
      "/api/x",
      {},
      AnalyzeEventSchema,
      onEvent,
    );
    await vi.waitFor(() => expect(push).toBeDefined());
    push?.(`${progress(1)}\n`);
    await vi.waitFor(() => expect(onEvent).toHaveBeenCalledTimes(1));
    result.current.abort();

    await expect(running).resolves.toEqual({ status: "aborted" });
    expect(onEvent).toHaveBeenCalledTimes(1);
  });
});
