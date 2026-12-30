import type { StreamJson, StreamJsonRequest } from "@/server/ai/client";

import { chunkString } from "./chunk";

export type FakeReply = {
  text: string;
  chunkSize?: number;
  stopReason?: string;
  refusalCategory?: string;
};

/**
 * A StreamJson that never touches the network: each call plays the next
 * reply, streamed in `chunkSize` pieces (default 64), and records the request.
 */
export function fakeStreamJson(
  replies: FakeReply[],
): StreamJson & { calls: StreamJsonRequest[] } {
  const calls: StreamJsonRequest[] = [];
  const streamJson = (request: StreamJsonRequest) => {
    calls.push(request);
    const reply = replies[calls.length - 1];
    if (reply === undefined) {
      throw new Error(`fakeStreamJson: no reply for call ${calls.length}`);
    }
    const chunks = chunkString(reply.text, reply.chunkSize ?? 64);
    return {
      chunks: (async function* () {
        yield* chunks;
      })(),
      final: async () => ({
        stopReason: reply.stopReason ?? "end_turn",
        text: reply.text,
        ...(reply.refusalCategory !== undefined && {
          refusalCategory: reply.refusalCategory,
        }),
      }),
    };
  };
  return Object.assign(streamJson, { calls });
}
