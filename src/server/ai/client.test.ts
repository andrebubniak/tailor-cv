import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { resetEnvCache } from "@/server/env";

import { createStreamJson, MODEL, type StreamJsonRequest } from "./client";

const Schema = z.object({ name: z.string() });

const request: StreamJsonRequest = {
  system: "Extract the name.",
  messages: [{ role: "user", content: "Jane Example" }],
  schema: Schema,
};

type FakeEvent = { type: string; delta?: { type: string; text?: string } };

/** Stands in for client.messages.stream: no network, no real client. */
function fakeClient(events: FakeEvent[], final: object) {
  const stream = vi.fn<(body: unknown, options?: unknown) => object>(() => ({
    async *[Symbol.asyncIterator]() {
      yield* events;
    },
    finalMessage: () => Promise.resolve(final),
  }));
  return { client: { messages: { stream } } as unknown as Anthropic, stream };
}

async function collect(chunks: AsyncIterable<string>): Promise<string[]> {
  const out: string[] = [];
  for await (const chunk of chunks) out.push(chunk);
  return out;
}

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("createStreamJson", () => {
  it("streams with the fixed model and settings", () => {
    const { client, stream } = fakeClient([], {
      stop_reason: "end_turn",
      content: [],
    });
    const controller = new AbortController();

    void createStreamJson(client)({ ...request, signal: controller.signal });

    expect(MODEL).toBe("claude-opus-5-5");
    expect(stream).toHaveBeenCalledTimes(1);
    const [body, options] = stream.mock.calls[0]!;
    expect(body).toEqual({
      model: "claude-opus-5-5",
      max_tokens: 32000,
      system: request.system,
      messages: request.messages,
      output_config: {
        effort: "medium",
        format: { type: "json_schema", schema: zodOutputFormat(Schema).schema },
      },
    });
    // No thinking param, no fallbacks, and no SDK-side parse that would throw
    // before the stop reason is checked.
    expect(body).not.toHaveProperty("thinking");
    expect(body).not.toHaveProperty("fallbacks");
    const format = (body as { output_config: { format: object } }).output_config
      .format;
    expect(format).not.toHaveProperty("parse");
    expect(options).toEqual({ signal: controller.signal });
  });

  it("yields only the text deltas and reads the final message", async () => {
    const { client } = fakeClient(
      [
        { type: "message_start" },
        { type: "content_block_delta", delta: { type: "thinking_delta" } },
        {
          type: "content_block_delta",
          delta: { type: "text_delta", text: '{"na' },
        },
        {
          type: "content_block_delta",
          delta: { type: "text_delta", text: 'me":"J"}' },
        },
        { type: "message_stop" },
      ],
      {
        stop_reason: "end_turn",
        stop_details: null,
        content: [
          { type: "thinking", thinking: "" },
          { type: "text", text: "ignored" },
          { type: "text", text: '{"name":"J"}' },
        ],
      },
    );

    const stream = createStreamJson(client)(request);

    expect(await collect(stream.chunks)).toEqual(['{"na', 'me":"J"}']);
    expect(await stream.final()).toEqual({
      stopReason: "end_turn",
      text: '{"name":"J"}',
    });
  });

  it("reports the refusal category", async () => {
    const { client } = fakeClient([], {
      stop_reason: "refusal",
      stop_details: { type: "refusal", category: "cyber", explanation: null },
      content: [],
    });

    expect(await createStreamJson(client)(request).final()).toEqual({
      stopReason: "refusal",
      text: "",
      refusalCategory: "cyber",
    });
  });

  it("reads the API key only when a call is made", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/tailor_cv_test");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    resetEnvCache();

    const streamJson = createStreamJson();

    expect(() => streamJson(request)).toThrow(
      expect.objectContaining({ name: "AppError", code: "api_key_missing" }),
    );
  });
});
