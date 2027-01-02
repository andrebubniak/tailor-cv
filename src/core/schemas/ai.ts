import { z } from "zod";

import {
  YearMonthSchema,
  type ProfileContentInput,
} from "@/core/schemas/profile";

// Output schemas of the two Claude calls. They are passed to
// zodOutputFormat, so they use only JSON-Schema-expressible Zod (no records,
// transforms, refinements or defaults), and the key order is deliberate:
// it drives Claude's output order and the streaming section tracker.

// Call 1 — profile extraction. No ids; unknown text fields are "", unknown
// start dates are null (never invented).
// Plain ints: the API does not enforce numeric bounds, so a bound here would
// turn a typo such as 2201 into an invalid extraction. draftToInput drops
// years outside the profile's range instead.
// The description reaches Claude in the JSON schema. A new schema per field,
// so each field carries it instead of sharing a reference.
const year = () => z.int().nullable().describe("4-digit year or null");
export const ProfileDraftSchema = z.object({
  contact: z.object({
    fullName: z.string(),
    email: z.string(),
    phone: z.string(),
    links: z.object({
      linkedin: z.string(),
      github: z.string(),
      portfolio: z.string(),
    }),
  }),
  tagline: z.string(),
  summary: z.string(),
  experience: z.array(
    z.object({
      role: z.string(),
      company: z.string(),
      start: z.string().nullable(),
      // "" when the CV gives no end date; `current` says whether it is ongoing.
      end: z.string(),
      current: z.boolean(),
      bullets: z.array(z.string()),
    }),
  ),
  projects: z.array(
    z.object({
      name: z.string(),
      technologies: z.array(z.string()),
      description: z.string(),
    }),
  ),
  education: z.array(
    z.object({
      degree: z.string(),
      institution: z.string(),
      startYear: year(),
      endYear: year(),
    }),
  ),
  skills: z.array(z.string()),
});
export type ProfileDraft = z.infer<typeof ProfileDraftSchema>;

const isYearMonth = (value: string) => YearMonthSchema.safeParse(value).success;
const inRange = (value: number | null) =>
  value !== null && value >= 1900 && value <= 2100 ? value : null;

/** Turns an extraction draft into review-form input; `ensureIds` assigns the ids. */
export function draftToInput(draft: ProfileDraft): {
  tagline: string;
  content: ProfileContentInput;
} {
  const { linkedin, github, portfolio } = draft.contact.links;
  return {
    tagline: draft.tagline,
    content: {
      contact: {
        fullName: draft.contact.fullName,
        email: draft.contact.email,
        phone: draft.contact.phone,
        links: {
          ...(linkedin && { linkedin }),
          ...(github && { github }),
          ...(portfolio && { portfolio }),
        },
      },
      summary: { text: draft.summary },
      experience: draft.experience.map(
        ({ role, company, start, end, current, bullets }) => ({
          role,
          company,
          start: start !== null && isYearMonth(start) ? start : null,
          // Ongoing only when the CV says so; an unknown end stays "" (not
          // stated), which the review form shows empty and Save accepts.
          end: current ? null : isYearMonth(end) ? end : "",
          bullets: bullets.map((text) => ({ text })),
        }),
      ),
      projects: draft.projects.map(({ description, ...item }) => ({
        ...item,
        description: { text: description },
      })),
      education: draft.education.map(({ startYear, endYear, ...item }) => ({
        ...item,
        startYear: inRange(startYear),
        endYear: inRange(endYear),
      })),
      skills: draft.skills.map((name) => ({ name })),
    },
  };
}

// Call 2 — tailored CV generation. Claude never writes roles, companies,
// dates, project names, technologies or degrees: code renders those from the
// profile, so the keys do not exist here.

export const JobSchema = z.object({
  title: z.string(),
  company: z.string().nullable(),
  location: z.string().nullable(),
  language: z.string(),
});
export type Job = z.infer<typeof JobSchema>;

export const KeywordSchema = z.object({
  term: z.string(),
  importance: z.enum(["required", "preferred"]),
});
export type Keyword = z.infer<typeof KeywordSchema>;

export const RequirementStatusSchema = z.enum(["met", "partial", "missing"]);
export type RequirementStatus = z.infer<typeof RequirementStatusSchema>;

export const RequirementSchema = z.object({
  id: z.string(),
  text: z.string(),
  terms: z.array(z.string()),
  status: RequirementStatusSchema,
  evidenceIds: z.array(z.string()),
  note: z.string(),
});
export type Requirement = z.infer<typeof RequirementSchema>;

export const CvTextSchema = z.object({
  text: z.string(),
  sourceIds: z.array(z.string()),
});
export type CvText = z.infer<typeof CvTextSchema>;

const label = z.string().max(40);

export const GenerationSchema = z.object({
  job: JobSchema,
  keywords: z.array(KeywordSchema),
  requirements: z.array(RequirementSchema),
  cv: z.object({
    headline: CvTextSchema,
    summary: CvTextSchema,
    experience: z.array(
      z.object({ sourceId: z.string(), bullets: z.array(CvTextSchema) }),
    ),
    projects: z.array(
      z.object({ sourceId: z.string(), description: CvTextSchema }),
    ),
    education: z.array(z.object({ sourceId: z.string() })),
    skills: z.array(z.string()),
  }),
  // Headings and date words: short, so they cannot carry claims (the
  // traceability checker also scans them).
  labels: z.object({
    summary: label,
    experience: label,
    projects: label,
    skills: label,
    education: label,
    present: label,
    months: z.array(label).length(12),
  }),
});
export type Generation = z.infer<typeof GenerationSchema>;
