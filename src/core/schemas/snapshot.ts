import { z } from "zod";

import { GenerationSchema } from "@/core/schemas/ai";
import { ProfileContentSchema } from "@/core/schemas/profile";

// ATS breakdown (spec §11) and the frozen copy stored with a saved CV (spec §7).

export const SectionNameSchema = z.enum([
  "contact",
  "summary",
  "experience",
  "skills",
  "education",
]);
export type SectionName = z.infer<typeof SectionNameSchema>;

export const FormatRuleSchema = z.enum([
  "layout",
  "startDates",
  "bulletLength",
  "wordCount",
  "emptySections",
]);
export type FormatRule = z.infer<typeof FormatRuleSchema>;

export const AtsLabelSchema = z.enum(["strong", "good", "needs_work"]);
export type AtsLabel = z.infer<typeof AtsLabelSchema>;

const score = z.number().min(0).max(100);
const count = z.int().min(0);

export const AtsResultSchema = z.object({
  total: z.int().min(0).max(100),
  label: AtsLabelSchema,
  keywords: z.object({
    score,
    matched: count,
    total: count,
    missing: z.array(z.string()),
  }),
  sections: z.object({ score, missing: z.array(SectionNameSchema) }),
  format: z.object({ score, failed: z.array(FormatRuleSchema) }),
});
export type AtsResult = z.infer<typeof AtsResultSchema>;

export const RequirementsSummarySchema = z.object({
  met: count,
  partial: count,
  missing: count,
});
export type RequirementsSummary = z.infer<typeof RequirementsSummarySchema>;

export const SavedCvSnapshotSchema = z.object({
  profile: ProfileContentSchema,
  profileName: z.string().min(1).max(60),
  generation: GenerationSchema,
  ats: AtsResultSchema,
  // Paths of CV texts rewritten for this job (spec §12), e.g. "cv.summary".
  rewritten: z.array(z.string()),
  requirementsSummary: RequirementsSummarySchema,
});
export type SavedCvSnapshot = z.infer<typeof SavedCvSnapshotSchema>;
