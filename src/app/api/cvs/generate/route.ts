import "server-only";

import { z } from "zod";

import { AppError } from "@/core/errors";
import {
  GenerateResultSchema,
  type GenerateEvent,
} from "@/core/schemas/stream";
import { createStreamJson } from "@/server/ai/client";
import { generateCv } from "@/server/ai/generate";
import * as profiles from "@/server/db/profiles";
import { requireAnthropicKey } from "@/server/env";
import { ndjsonResponse } from "@/server/http/ndjson";

// Writes a CV tailored to a job description and streams it as NDJSON
// (see README: Architecture). Nothing is saved here: the owner reviews the
// result first.

const streamJson = createStreamJson();

// The job description has the same limits as in the result it comes back in.
// It is not trimmed: it is used verbatim.
const BodySchema = z.object({
  profileId: z.uuid(),
  jobDescription: GenerateResultSchema.shape.jobDescription,
});

/** The JSON body, or AppError("invalid_input"). */
async function readBody(request: Request) {
  const json: unknown = await request.json().catch(() => undefined);
  const body = BodySchema.safeParse(json);
  if (!body.success) throw new AppError("invalid_input");
  return body.data;
}

export function POST(request: Request): Response {
  return ndjsonResponse<GenerateEvent>(async (send, signal) => {
    // First, so a missing key is reported before anything else is read.
    requireAnthropicKey();
    const { profileId, jobDescription } = await readBody(request);
    const profile = await profiles.get(profileId);
    if (!profile) throw new AppError("profile_missing");

    const result = await generateCv({
      profileId,
      profileName: profile.name,
      profile: profile.content,
      jobDescription,
      streamJson,
      signal,
      emit: send,
    });
    send({ type: "result", result });
  }, request);
}
