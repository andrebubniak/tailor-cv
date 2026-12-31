import { z } from "zod";

// Profile shape and field limits.

const text = (max: number) => z.string().max(max);
const requiredText = (max: number) =>
  text(max).refine((value) => value.trim() !== "", "Required");

// Links are stored as typed, so "github.com/jane-example" is checked as if it
// had https:// in front. An empty string means "no link".
function isWebLink(value: string): boolean {
  if (value === "") return true;
  if (/\s/.test(value)) return false;
  const url = URL.parse(
    /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`,
  );
  return (
    url !== null &&
    (url.protocol === "https:" || url.protocol === "http:") &&
    url.hostname.includes(".") &&
    url.username === "" &&
    url.password === ""
  );
}

const link = text(300).refine(isWebLink, "Invalid URL").optional();
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;
const year = z.int().min(MIN_YEAR).max(MAX_YEAR);

// "YYYY-MM", with the year in the same range as education years.
export const YearMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .refine((value) => {
    const y = Number(value.slice(0, 4));
    return y >= MIN_YEAR && y <= MAX_YEAR;
  });
// An end date: "YYYY-MM", null for Present, or "" when the CV does not state
// it. An unknown end is kept as unknown, never turned into a date or Present.
const EndDateSchema = z.union([YearMonthSchema, z.literal("")]).nullable();

// The stored profile and the edit form differ only in how ids are validated.
function contentSchema<Id extends z.ZodType<string | undefined>>(
  id: (format: RegExp) => Id,
) {
  return z.object({
    contact: z.object({
      fullName: requiredText(100),
      email: z.email().max(254),
      phone: text(40),
      links: z.object({ linkedin: link, github: link, portfolio: link }),
    }),
    summary: z.object({ id: id(/^s1$/), text: text(1200) }),
    experience: z
      .array(
        z.object({
          id: id(/^e[1-9]\d*$/),
          role: text(120),
          company: text(120),
          start: YearMonthSchema.nullable(),
          end: EndDateSchema,
          bullets: z
            .array(
              z.object({ id: id(/^e[1-9]\d*b[1-9]\d*$/), text: text(400) }),
            )
            .max(12),
        }),
      )
      .max(20),
    projects: z
      .array(
        z.object({
          id: id(/^p[1-9]\d*$/),
          name: text(120),
          technologies: z.array(text(40)).max(20),
          description: z.object({ id: id(/^p[1-9]\d*d$/), text: text(400) }),
        }),
      )
      .max(20),
    education: z
      .array(
        z.object({
          id: id(/^d[1-9]\d*$/),
          degree: text(120),
          institution: text(120),
          startYear: year.nullable(),
          endYear: year.nullable(),
        }),
      )
      .max(10),
    skills: z
      .array(z.object({ id: id(/^k[1-9]\d*$/), name: text(40) }))
      .max(80),
  });
}

export const ProfileContentSchema = contentSchema((format) =>
  z.string().regex(format),
);
export type ProfileContent = z.infer<typeof ProfileContentSchema>;

export const ProfileContentInputSchema = contentSchema(() =>
  z.string().optional(),
);
export type ProfileContentInput = z.infer<typeof ProfileContentInputSchema>;

// An imported draft before review: the same shape and ids as a
// stored profile, but only the structure is checked. Claude returns "" for
// unknown fields, and an over-long or malformed value is fixed in the review
// form, where Save applies ProfileContentSchema.
const anyLink = z.string().optional();
export const ProfileDraftContentSchema = z.object({
  contact: z.object({
    fullName: z.string(),
    email: z.string(),
    phone: z.string(),
    links: z.object({ linkedin: anyLink, github: anyLink, portfolio: anyLink }),
  }),
  summary: z.object({ id: z.string(), text: z.string() }),
  experience: z.array(
    z.object({
      id: z.string(),
      role: z.string(),
      company: z.string(),
      start: z.string().nullable(),
      end: z.string().nullable(),
      bullets: z.array(z.object({ id: z.string(), text: z.string() })),
    }),
  ),
  projects: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      technologies: z.array(z.string()),
      description: z.object({ id: z.string(), text: z.string() }),
    }),
  ),
  education: z.array(
    z.object({
      id: z.string(),
      degree: z.string(),
      institution: z.string(),
      startYear: z.number().nullable(),
      endYear: z.number().nullable(),
    }),
  ),
  skills: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type ProfileDraftContent = z.infer<typeof ProfileDraftContentSchema>;

export const ProfileFormSchema = z.object({
  profileId: z.uuid().optional(),
  name: requiredText(60),
  tagline: text(60),
  content: ProfileContentInputSchema,
  pendingFileKey: z.string().optional(),
  /** The uploaded file's own name, shown on the profile; never a path. */
  sourceFileName: z.string().max(255).optional(),
});
export type ProfileForm = z.input<typeof ProfileFormSchema>;

// A deleted highest id may be reused: saved CVs keep a frozen snapshot of the profile.
/**
 * Keeps every well-formed, unique id of `items` and gives the other items the
 * next number after the highest one kept.
 */
function assignIds<T extends { id?: string }>(
  items: T[],
  prefix: string,
): (T & { id: string })[] {
  const format = new RegExp(`^${prefix}([1-9]\\d*)$`);
  const kept = new Set<string>();
  let highest = 0;
  const existing = items.map(({ id }) => {
    const match = id === undefined ? null : format.exec(id);
    if (!match || kept.has(match[0])) return undefined;
    kept.add(match[0]);
    highest = Math.max(highest, Number(match[1]));
    return match[0];
  });
  return items.map((item, index) => ({
    ...item,
    id: existing[index] ?? `${prefix}${++highest}`,
  }));
}

/**
 * Completes the ids of an edited profile. Ids already assigned never change.
 * Checks no field values, so it also completes an imported draft
 * (ProfileDraftContent has the same TypeScript shape as ProfileContent).
 */
export function ensureIds(input: ProfileContentInput): ProfileContent {
  return {
    contact: input.contact,
    summary: { ...input.summary, id: "s1" },
    experience: assignIds(input.experience, "e").map((item) => ({
      ...item,
      bullets: assignIds(item.bullets, `${item.id}b`),
    })),
    projects: assignIds(input.projects, "p").map((item) => ({
      ...item,
      description: { ...item.description, id: `${item.id}d` },
    })),
    education: assignIds(input.education, "d"),
    skills: assignIds(input.skills, "k"),
  };
}
