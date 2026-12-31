"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";

import { AppError } from "@/core/errors";
import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import { GenerateResultSchema } from "@/core/schemas/stream";
import { evaluateGeneration } from "@/server/ai/generate";
import * as cvs from "@/server/db/cvs";
import * as profiles from "@/server/db/profiles";

// Saved CV mutations (see README: The no-fabrication rule). The generation
// comes from the browser, so it is checked again against the stored profile
// and scored again here; nothing the browser computed is stored.

export type SaveCvInput = {
  profileId: string;
  jobDescription: string;
  generation: Generation;
};

export type SaveCvResult =
  | { ok: true; id: string }
  | {
      ok: false;
      code: "profile_missing" | "profile_changed" | "invalid_input";
    };

const SaveCvSchema = z.object({
  profileId: z.uuid(),
  jobDescription: GenerateResultSchema.shape.jobDescription,
  generation: GenerationSchema,
});

const failure = (
  code: Extract<SaveCvResult, { ok: false }>["code"],
): SaveCvResult => ({ ok: false, code });

// Never the error itself: a database error can quote the CV it was given.
const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : typeof error;

/**
 * Saves a generated CV, with the job details as the owner edited them, and
 * goes to it. Refused, with nothing stored, when the profile is gone
 * (`profile_missing`) or no longer backs every line (`profile_changed`).
 */
export async function saveCv(input: SaveCvInput): Promise<SaveCvResult> {
  // A Server Action is a public endpoint: the argument type is not a guarantee.
  const parsed = SaveCvSchema.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  const { profileId, jobDescription, generation } = parsed.data;

  let id: string;
  try {
    const profile = await profiles.get(profileId);
    if (profile === null) return failure("profile_missing");

    // The profile may have been edited since the CV was written.
    const { violations, ...scores } = evaluateGeneration(
      profile.content,
      generation,
    );
    if (violations.length > 0) return failure("profile_changed");

    ({ id } = await cvs.create({
      profileId,
      jobDescription,
      snapshot: {
        profile: profile.content,
        profileName: profile.name,
        generation,
        ...scores,
      },
    }));
  } catch (error) {
    // Deleted between the check and the insert.
    if (error instanceof AppError && error.code === "profile_missing") {
      return failure("profile_missing");
    }
    console.error(`saveCv: save failed (${errorName(error)})`);
    throw new Error("saveCv failed");
  }

  revalidatePath("/cvs");
  redirect(`/cvs/${id}`);
}

/**
 * Deletes a saved CV and goes to My CVs. Its profile is not touched. An id
 * that is not a UUID is AppError("not_found"); a CV that is already gone
 * counts as deleted.
 */
export async function deleteCv(id: string): Promise<void> {
  if (!z.uuid().safeParse(id).success) throw new AppError("not_found");

  try {
    await cvs.remove(id);
  } catch (error) {
    if (!(error instanceof AppError && error.code === "not_found")) {
      console.error(`deleteCv: delete failed (${errorName(error)})`);
      throw new Error("deleteCv failed");
    }
  }

  revalidatePath("/cvs");
  // Replace: Back must not return to the deleted CV's page.
  redirect("/cvs", RedirectType.replace);
}
