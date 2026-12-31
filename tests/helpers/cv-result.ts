// Generate results for UI tests, scored by the same pure code as the server.

import { scoreAts, summarizeRequirements } from "@/core/ats";
import { buildCvDocument } from "@/core/cv-document";
import { detectRewritten } from "@/core/rewritten";
import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";
import type { SavedCvSnapshot } from "@/core/schemas/snapshot";
import type { GenerateResult } from "@/core/schemas/stream";

import frontendEnJson from "../fixtures/generations/frontend-en.json";
import nurseEnJson from "../fixtures/generations/nurse-en.json";
import janeJson from "../fixtures/jane-example.profile.json";
import nurseJson from "../fixtures/nurse.profile.json";

export const JANE_PROFILE_ID = "0b6f3c1e-4d2a-4f7b-9c8e-1a2b3c4d5e6f";
export const NURSE_PROFILE_ID = "6a1d2c3b-4e5f-4a7b-8c9d-0e1f2a3b4c5d";

export const jane = (): ProfileContent => ProfileContentSchema.parse(janeJson);
export const nurse = (): ProfileContent =>
  ProfileContentSchema.parse(nurseJson);
export const frontendEn = (): Generation =>
  GenerationSchema.parse(frontendEnJson);
export const nurseEn = (): Generation => GenerationSchema.parse(nurseEnJson);

/** At least 50 characters, as the generate route requires. */
export const JOB_DESCRIPTION =
  "We are hiring a frontend developer to build accessible web apps with React.";
export const NURSE_JOB_DESCRIPTION =
  "Registered nurse for a medical-surgical unit. Day and night shifts available.";

export function resultFor(
  profileId: string,
  profileName: string,
  profile: ProfileContent,
  generation: Generation,
  jobDescription: string,
): GenerateResult {
  const rewritten = detectRewritten(profile, generation);
  const doc = buildCvDocument(profile, generation, rewritten);
  return {
    profileId,
    profileName,
    jobDescription,
    generation,
    ats: scoreAts(doc, generation.keywords),
    rewritten,
    requirementsSummary: summarizeRequirements(generation.requirements),
  };
}

export const janeResult = () =>
  resultFor(JANE_PROFILE_ID, "Frontend", jane(), frontendEn(), JOB_DESCRIPTION);

export const nurseResult = () =>
  resultFor(
    NURSE_PROFILE_ID,
    "Nursing",
    nurse(),
    nurseEn(),
    NURSE_JOB_DESCRIPTION,
  );

/** The frozen copy a saved CV keeps of a result and its profile. */
export function snapshotOf(
  result: GenerateResult,
  profile: ProfileContent,
): SavedCvSnapshot {
  const { profileName, generation, ats, rewritten, requirementsSummary } =
    result;
  return {
    profile,
    profileName,
    generation,
    ats,
    rewritten,
    requirementsSummary,
  };
}
