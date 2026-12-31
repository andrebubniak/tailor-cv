import type { z } from "zod";

import { ProfileFormSchema } from "@/core/schemas/profile";

// Profile form validation, shared by the review form (fast feedback) and the
// saveProfile action (the authority). Errors are message keys, never values,
// so no profile content ends up in an error.

export const VALIDATION_KEYS = [
  "required",
  "email",
  "url",
  "tooLong",
  "tooMany",
  "date",
  "year",
  "invalid",
] as const;
export type ValidationKey = (typeof VALIDATION_KEYS)[number];
export type ValidationMessageKey = `validation.${ValidationKey}`;

/** Field path ("content.contact.email") → message key. */
export type FieldErrors = Record<string, ValidationMessageKey>;

export type ProfileFormData = z.output<typeof ProfileFormSchema>;

const DATE_FIELDS = new Set(["start", "end"]);

function valueAt(input: unknown, path: PropertyKey[]): unknown {
  let value = input;
  for (const key of path) {
    if (typeof value !== "object" || value === null) return undefined;
    value = (value as Record<PropertyKey, unknown>)[key];
  }
  return value;
}

function keyFor(issue: z.core.$ZodIssue, input: unknown): ValidationKey {
  const field = issue.path.at(-1);
  const value = valueAt(input, issue.path);
  if (typeof value === "string" && value.trim() === "") {
    // An empty value where one is needed (a name, an email).
    if (issue.code === "custom" || issue.code === "invalid_format") {
      return "required";
    }
  }
  if (issue.code === "too_big") {
    if (issue.origin === "array") return "tooMany";
    if (issue.origin === "string") return "tooLong";
  }
  if (typeof field === "string" && DATE_FIELDS.has(field)) return "date";
  if (field === "startYear" || field === "endYear") return "year";
  if (issue.code === "invalid_format" && issue.format === "email") {
    return "email";
  }
  if (issue.code === "custom") {
    if (issue.message === "Invalid URL") return "url";
    if (issue.message === "Required") return "required";
  }
  return "invalid";
}

export function validateProfileForm(
  input: unknown,
):
  | { ok: true; data: ProfileFormData }
  | { ok: false; fieldErrors: FieldErrors } {
  const result = ProfileFormSchema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };

  const fieldErrors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const path = issue.path.map(String).join(".");
    fieldErrors[path] ??= `validation.${keyFor(issue, input)}`;
  }
  return { ok: false, fieldErrors };
}
