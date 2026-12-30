import "server-only";

import type Anthropic from "@anthropic-ai/sdk";

import { createSectionTracker } from "@/core/json-sections";
import { draftToInput, ProfileDraftSchema } from "@/core/schemas/ai";
import { ensureIds, type ProfileDraftContent } from "@/core/schemas/profile";
import type { ProgressEvent, ProgressId } from "@/core/schemas/stream";

import { readJson, type StreamJson } from "./client";
import { toAppError } from "./errors";
import { EXTRACTION_REQUEST, EXTRACTION_SYSTEM } from "./prompts";

export type CvSource =
  { kind: "pdf"; data: Uint8Array } | { kind: "docx"; html: string };

// Extraction keys that drive a progress step, in output order. `tagline` and
// `summary` belong to the contact step and emit nothing of their own.
const STEPS: Partial<Record<string, ProgressId>> = {
  contact: "contact",
  experience: "experience",
  projects: "projects",
  education: "education",
  skills: "skills",
};
const STEP_ORDER: ProgressId[] = [
  "contact",
  "experience",
  "projects",
  "education",
  "skills",
];

/** Progress for a completed section. The value is not validated yet. */
function progressFor(key: string, value: unknown): ProgressEvent | undefined {
  const id = STEPS[key];
  if (id === undefined) return undefined;
  const base = {
    type: "progress" as const,
    step: STEP_ORDER.indexOf(id) + 1,
    total: STEP_ORDER.length,
    id,
  };
  if (id === "contact") {
    const links = (value as { links?: unknown } | null)?.links;
    const count =
      typeof links === "object" && links !== null
        ? Object.values(links).filter(
            (link) => typeof link === "string" && link !== "",
          ).length
        : 0;
    return { ...base, values: { links: count } };
  }
  return {
    ...base,
    values: { count: Array.isArray(value) ? value.length : 0 },
  };
}

function userMessage(source: CvSource): Anthropic.MessageParam {
  if (source.kind === "pdf") {
    return {
      role: "user",
      content: [
        {
          type: "document",
          source: {
            type: "base64",
            media_type: "application/pdf",
            data: Buffer.from(source.data).toString("base64"),
          },
        },
        { type: "text", text: EXTRACTION_REQUEST },
      ],
    };
  }
  return {
    role: "user",
    content: [
      {
        type: "text",
        text: `${EXTRACTION_REQUEST}\n\nThe CV, converted to HTML:\n<cv>\n${source.html}\n</cv>`,
      },
    ],
  };
}

/**
 * Reads a CV with Claude and returns an unreviewed profile draft with ids.
 * Reports progress as each section of the reply completes. Throws AppError.
 */
export async function analyzeCv({
  source,
  streamJson,
  signal,
  onProgress,
}: {
  source: CvSource;
  streamJson: StreamJson;
  signal?: AbortSignal;
  onProgress: (event: ProgressEvent) => void;
}): Promise<{ tagline: string; content: ProfileDraftContent }> {
  try {
    const stream = streamJson({
      system: EXTRACTION_SYSTEM,
      messages: [userMessage(source)],
      schema: ProfileDraftSchema,
      ...(signal && { signal }),
    });
    const tracker = createSectionTracker((key, value) => {
      const event = progressFor(key, value);
      if (event) onProgress(event);
    });
    for await (const chunk of stream.chunks) tracker.push(chunk);

    const draft = await readJson(
      stream,
      ProfileDraftSchema,
      "profile extraction",
    );
    const { tagline, content } = draftToInput(draft);
    return { tagline, content: ensureIds(content) };
  } catch (e) {
    throw toAppError(e);
  }
}
