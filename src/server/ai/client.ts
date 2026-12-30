import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

import { AppError } from "@/core/errors";
import { requireAnthropicKey } from "@/server/env";

// The one place that talks to the Claude API (see README: Architecture).

/** Fixed: every result comes from this model, with no fallback. */
export const MODEL = "claude-opus-5-5";
const MAX_TOKENS = 32_000;

export type JsonStreamResult = {
  stopReason: string | null;
  /** The last text block of the reply: the JSON answer. */
  text: string;
  /** Why Claude declined; for server logs only. */
  refusalCategory?: string;
};

export type JsonStream = {
  /** Text deltas of the answer, in order. */
  chunks: AsyncIterable<string>;
  final(): Promise<JsonStreamResult>;
};

export type StreamJsonRequest = {
  system: string;
  messages: Anthropic.MessageParam[];
  schema: z.ZodType;
  signal?: AbortSignal;
};

export type StreamJson = (request: StreamJsonRequest) => JsonStream;

/**
 * Streams a structured-output reply. Without `client`, one is created on the
 * first call with the key from the environment, so importing this module
 * never needs a key.
 */
export function createStreamJson(client?: Anthropic): StreamJson {
  let anthropic = client;
  return ({ system, messages, schema, signal }) => {
    anthropic ??= new Anthropic({ apiKey: requireAnthropicKey() });

    // Only the JSON schema is sent. zodOutputFormat also returns a `parse`
    // that the SDK would run inside the stream, throwing on a refused or
    // cut-off reply before its stop reason could be read; readJson validates
    // with Zod instead.
    const { type, schema: jsonSchema } = zodOutputFormat(schema);
    const stream = anthropic.messages.stream(
      {
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system,
        messages,
        output_config: {
          effort: "medium",
          format: { type, schema: jsonSchema },
        },
      },
      { signal },
    );

    return {
      chunks: (async function* () {
        for await (const event of stream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            yield event.delta.text;
          }
        }
      })(),
      async final() {
        const message = await stream.finalMessage();
        const texts = message.content.filter((block) => block.type === "text");
        const category = message.stop_details?.category;
        return {
          stopReason: message.stop_reason,
          text: texts.at(-1)?.text ?? "",
          ...(category != null && { refusalCategory: category }),
        };
      },
    };
  };
}

/**
 * Waits for the reply and returns it validated by `schema`. Any stop other
 * than `end_turn` is an error: a cut-off reply is `cut_off`, a refusal is
 * `refused` (its category is logged here, never sent to the browser), and
 * anything else, including JSON that breaks the schema, is `ai_invalid`.
 */
export async function readJson<T>(
  stream: JsonStream,
  schema: z.ZodType<T>,
  context: string,
): Promise<T> {
  const { stopReason, text, refusalCategory } = await stream.final();
  if (stopReason === "refusal") {
    console.warn(
      `Claude declined the ${context} (category: ${refusalCategory ?? "none"})`,
    );
    throw new AppError("refused");
  }
  if (
    stopReason === "max_tokens" ||
    stopReason === "model_context_window_exceeded"
  ) {
    throw new AppError("cut_off");
  }
  if (stopReason !== "end_turn") throw new AppError("ai_invalid");

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AppError("ai_invalid");
  }
  const result = schema.safeParse(json);
  if (!result.success) throw new AppError("ai_invalid");
  return result.data;
}
