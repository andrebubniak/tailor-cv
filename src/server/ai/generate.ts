import "server-only";

import type Anthropic from "@anthropic-ai/sdk";

import { scoreAts, summarizeRequirements } from "@/core/ats";
import { buildCvDocument } from "@/core/cv-document";
import { AppError } from "@/core/errors";
import { createSectionTracker } from "@/core/json-sections";
import { detectRewritten } from "@/core/rewritten";
import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import type { ProfileContent } from "@/core/schemas/profile";
import type { AtsResult, RequirementsSummary } from "@/core/schemas/snapshot";
import type {
  GenerateEvent,
  GenerateResult,
  ProgressEvent,
} from "@/core/schemas/stream";
import { checkTraceability, type Violation } from "@/core/traceability";

import { readJson, type JsonStream, type StreamJson } from "./client";
import { toAppError } from "./errors";
import { GENERATION_SYSTEM, generationRequest, retryRequest } from "./prompts";

// The tailored CV call (see README: The no-fabrication rule): stream, check,
// one retry with the violations, then score.

const TOTAL_STEPS = 4;
/** Calls per generation: the first answer plus one retry. */
const MAX_ATTEMPTS = 2;

export type Evaluation = {
  violations: Violation[];
  ats: AtsResult;
  rewritten: string[];
  requirementsSummary: RequirementsSummary;
};

/**
 * Checks, marks and scores a generation against a profile. Pure, so saving a
 * CV and rendering its PDF can repeat it on the server.
 */
export function evaluateGeneration(
  profile: ProfileContent,
  gen: Generation,
): Evaluation {
  const rewritten = detectRewritten(profile, gen);
  const doc = buildCvDocument(profile, gen, rewritten);
  return {
    violations: checkTraceability(profile, gen),
    ats: scoreAts(doc, gen.keywords),
    rewritten,
    requirementsSummary: summarizeRequirements(gen.requirements),
  };
}

const step = (
  n: number,
  id: ProgressEvent["id"],
  values?: ProgressEvent["values"],
): ProgressEvent => ({
  type: "progress",
  step: n,
  total: TOTAL_STEPS,
  id,
  ...(values && { values }),
});

const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);

/** The event for a completed section of the answer. The value is not validated yet. */
function eventFor(
  key: string,
  value: unknown,
  profileName: string,
): GenerateEvent | undefined {
  switch (key) {
    case "job": {
      const job = GenerationSchema.shape.job.safeParse(value);
      return job.success ? { type: "job", job: job.data } : undefined;
    }
    case "keywords":
      return step(1, "keywords", { count: count(value) });
    case "requirements":
      return step(2, "requirements", { count: count(value), profileName });
    case "cv":
      return step(3, "write");
    default:
      return undefined;
  }
}

/** The final answer, read once, so its text can be replayed in the retry. */
async function settle(stream: JsonStream) {
  const final = await stream.final();
  const generation = await readJson(
    { chunks: stream.chunks, final: () => Promise.resolve(final) },
    GenerationSchema,
    "CV generation",
  );
  return { generation, text: final.text };
}

/**
 * Writes a tailored CV with Claude, checks it against the profile and scores
 * it. An answer that fails the check is sent back once with its violations;
 * a second failure throws AppError("check_failed") with the violations as
 * `details`. Throws AppError for every other failure too.
 *
 * Progress: each event is emitted at most once and steps only move forward,
 * so a retry's sections (already reported by the first answer) emit nothing;
 * `score` follows the passing check. Once `signal` aborts, nothing more is
 * emitted and no further call is made.
 */
export async function generateCv({
  profileId,
  profileName,
  profile,
  jobDescription,
  streamJson,
  signal,
  emit,
}: {
  profileId: string;
  profileName: string;
  profile: ProfileContent;
  jobDescription: string;
  streamJson: StreamJson;
  signal?: AbortSignal;
  emit: (event: GenerateEvent) => void;
}): Promise<GenerateResult> {
  let jobSent = false;
  let lastStep = 0;
  const send = (event: GenerateEvent) => {
    if (signal?.aborted) return;
    if (event.type === "job") {
      if (jobSent) return;
      jobSent = true;
    } else if (event.type === "progress") {
      if (event.step <= lastStep) return;
      lastStep = event.step;
    }
    emit(event);
  };
  const stopIfAborted = () => {
    if (signal?.aborted) throw toAppError(signal.reason);
  };

  try {
    // Contact details are never written by Claude (code renders them), so
    // they are not sent.
    const { summary, experience, projects, education, skills } = profile;
    const facts = { summary, experience, projects, education, skills };
    const messages: Anthropic.MessageParam[] = [
      {
        role: "user",
        content: generationRequest(
          JSON.stringify(facts, null, 2),
          jobDescription,
        ),
      },
    ];

    for (let attempt = 1; ; attempt += 1) {
      stopIfAborted();
      const stream = streamJson({
        system: GENERATION_SYSTEM,
        messages: [...messages],
        schema: GenerationSchema,
        ...(signal && { signal }),
      });
      const tracker = createSectionTracker((key, value) => {
        const event = eventFor(key, value, profileName);
        if (event) send(event);
      });
      for await (const chunk of stream.chunks) {
        stopIfAborted();
        tracker.push(chunk);
      }
      stopIfAborted();

      const { generation, text } = await settle(stream);
      const { violations, ...scores } = evaluateGeneration(profile, generation);
      if (violations.length === 0) {
        stopIfAborted();
        send(step(4, "score"));
        return {
          profileId,
          profileName,
          jobDescription,
          generation,
          ...scores,
        };
      }
      if (attempt >= MAX_ATTEMPTS) {
        throw new AppError("check_failed", violations);
      }
      messages.push(
        { role: "assistant", content: text },
        { role: "user", content: retryRequest(violations) },
      );
    }
  } catch (e) {
    throw toAppError(e);
  }
}
