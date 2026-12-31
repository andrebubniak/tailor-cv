"use server";

import path from "node:path";

import { revalidatePath } from "next/cache";

import { AppError, type ErrorCode } from "@/core/errors";
import { mimeTypeOf, type UploadKind } from "@/core/files";
import { validateProfileForm, type FieldErrors } from "@/core/profile-form";
import { ensureIds, type ProfileForm } from "@/core/schemas/profile";
import * as profiles from "@/server/db/profiles";
import { createFileStore } from "@/server/files";

// Profile mutations (see README: Privacy for where CV files live).

export type SaveProfileResult =
  | { ok: true; id: string }
  // `code` is set when the failure is not about one field.
  | { ok: false; fieldErrors: FieldErrors; code?: ErrorCode };

const failure = (code: ErrorCode): SaveProfileResult => ({
  ok: false,
  code,
  fieldErrors: {},
});

const codeOf = (error: unknown): ErrorCode =>
  error instanceof AppError ? error.code : "unknown";

// Never the error itself: a database error can quote the profile it was given.
function logFailure(step: string, error: unknown): void {
  const name = error instanceof Error ? error.name : typeof error;
  console.error(`saveProfile: ${step} failed (${name})`);
}

/**
 * Validates and saves a profile, new or existing (`profileId`). A pending
 * upload becomes the profile's stored file only once the profile is saved,
 * and the previous file is removed only after that move. If the move fails,
 * the save is undone, so a profile never points at a file it does not have.
 */
export async function saveProfile(
  input: ProfileForm,
): Promise<SaveProfileResult> {
  // A Server Action is a public endpoint: the argument type is not a guarantee.
  const valid = validateProfileForm(input);
  if (!valid.ok) return { ok: false, fieldErrors: valid.fieldErrors };
  const { profileId, name, tagline, pendingFileKey, sourceFileName } =
    valid.data;

  const files = createFileStore();
  if (pendingFileKey !== undefined) {
    try {
      if (!(await files.hasPending(pendingFileKey))) {
        return failure("invalid_input");
      }
    } catch (error) {
      logFailure("pending check", error);
      return failure("unknown");
    }
  }

  const data = { name, tagline, content: ensureIds(valid.data.content) };

  let id: string;
  let previous: profiles.StoredProfile | null = null;
  try {
    if (profileId === undefined) {
      ({ id } = await profiles.create(data));
    } else {
      previous = await profiles.get(profileId);
      if (previous === null) return failure("not_found");
      id = profileId;
      await profiles.update(id, data);
    }
  } catch (error) {
    if (!(error instanceof AppError)) logFailure("save", error);
    return failure(codeOf(error));
  }

  if (pendingFileKey !== undefined) {
    try {
      const sourceFileKey = await files.promote(
        pendingFileKey,
        id,
        previous?.sourceFileKey ?? null,
      );
      const kind = path.extname(sourceFileKey).slice(1) as UploadKind;
      await profiles.setSourceFile(id, {
        sourceFileName:
          plainFileName(sourceFileName) ??
          previous?.sourceFileName ??
          `cv.${kind}`,
        sourceFileKey,
        sourceMimeType: mimeTypeOf(kind),
      });
    } catch (error) {
      if (!(error instanceof AppError)) logFailure("file move", error);
      await undo(id, previous);
      return failure(codeOf(error));
    }
  }

  revalidatePath("/profiles");
  return { ok: true, id };
}

/** The name without any folders ("C:\fakepath\cv.pdf" → "cv.pdf"), if any. */
function plainFileName(name: string | undefined): string | undefined {
  const base = name?.split(/[\\/]/).at(-1)?.trim();
  return base === undefined || base === "" ? undefined : base;
}

/** Deletes a profile just created, or puts back the one just updated. */
async function undo(
  id: string,
  previous: profiles.StoredProfile | null,
): Promise<void> {
  try {
    if (previous === null) {
      await profiles.remove(id);
    } else {
      const { name, tagline, content } = previous;
      await profiles.update(id, { name, tagline, content });
    }
  } catch (error) {
    logFailure("undo", error);
  }
}
