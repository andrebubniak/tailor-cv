import { z } from "zod";

import { ERROR_CODES } from "@/core/errors";
import { GenerationSchema, JobSchema } from "@/core/schemas/ai";
import { ProfileDraftContentSchema } from "@/core/schemas/profile";
import {
  AtsResultSchema,
  RequirementsSummarySchema,
} from "@/core/schemas/snapshot";

// NDJSON events of the two streaming routes (see README: Architecture). Our own
// wire format, never sent to Claude. Events carry ids and codes, not text: the
// browser renders them in the UI language.

export const ErrorCodeSchema = z.enum(ERROR_CODES);

export const ProgressIdSchema = z.enum([
  "contact",
  "experience",
  "projects",
  "education",
  "skills",
  "keywords",
  "requirements",
  "write",
  "score",
]);
export type ProgressId = z.infer<typeof ProgressIdSchema>;

export const ProgressEventSchema = z.object({
  type: z.literal("progress"),
  step: z.int().min(1),
  total: z.int().min(1),
  id: ProgressIdSchema,
  // Placeholders of the step's message, e.g. { count: 2 } → "2 roles found".
  values: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});
export type ProgressEvent = z.infer<typeof ProgressEventSchema>;

export const AnalyzeEventSchema = z.discriminatedUnion("type", [
  ProgressEventSchema,
  z.object({
    type: z.literal("result"),
    tagline: z.string(),
    // Unreviewed: the owner fixes gaps in the review form before Save.
    content: ProfileDraftContentSchema,
    pendingFileKey: z.string().regex(/^[0-9a-f-]{36}\.(pdf|docx)$/),
    sourceFileName: z.string(),
  }),
  z.object({ type: z.literal("error"), code: ErrorCodeSchema }),
]);
export type AnalyzeEvent = z.infer<typeof AnalyzeEventSchema>;

export const GenerateResultSchema = z.object({
  profileId: z.uuid(),
  profileName: z.string().min(1).max(60),
  jobDescription: z.string().min(50).max(20_000),
  generation: GenerationSchema,
  ats: AtsResultSchema,
  rewritten: z.array(z.string()),
  requirementsSummary: RequirementsSummarySchema,
});
export type GenerateResult = z.infer<typeof GenerateResultSchema>;

export const GenerateEventSchema = z.discriminatedUnion("type", [
  ProgressEventSchema,
  z.object({ type: z.literal("job"), job: JobSchema }),
  z.object({ type: z.literal("result"), result: GenerateResultSchema }),
  z.object({
    type: z.literal("error"),
    code: ErrorCodeSchema,
    violations: z.array(z.string()).optional(),
  }),
]);
export type GenerateEvent = z.infer<typeof GenerateEventSchema>;
