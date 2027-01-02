// The CV view-model (see README: Architecture): the one description of the CV
// that both the preview and the PDF render. Pure. Facts come from the profile
// only; Claude's generation supplies the written lines, the choice and order of
// entries, and the headings and date words.

import { sameTerm } from "@/core/normalize";
import type { Generation } from "@/core/schemas/ai";
import type { ProfileContent } from "@/core/schemas/profile";

export type CvLine = { path: string; text: string; rewritten: boolean };

export type CvDocument = {
  language: string;
  name: string;
  headline: CvLine;
  contact: string[];
  // Contact links alone do not say how to reach the person (ATS sections).
  hasEmailOrPhone: boolean;
  labels: Generation["labels"];
  sections: Array<
    | { kind: "summary"; line: CvLine }
    | {
        kind: "experience";
        // `dates` cannot say whether the start is known (ATS format).
        entries: Array<{
          title: string;
          dates: string;
          hasStart: boolean;
          bullets: CvLine[];
        }>;
      }
    | {
        kind: "projects";
        entries: Array<{ title: string; description: CvLine }>;
      }
    | { kind: "skills"; text: string }
    | { kind: "education"; entries: string[] }
  >;
};

const ENGLISH_LABELS: Generation["labels"] = {
  summary: "Summary",
  experience: "Experience",
  projects: "Projects",
  skills: "Skills",
  education: "Education",
  present: "Present",
  months: [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ],
};

const filled = (value: string) => value.trim() !== "";

/** Joins the values that are there, so a missing one leaves no separator. */
const join = (values: string[], separator: string) =>
  values.filter(filled).join(separator);

const or = (value: string | undefined, fallback: string) =>
  value !== undefined && filled(value) ? value : fallback;

/** The labels, with the English word wherever one is blank. */
function withFallbacks(labels: Generation["labels"]): Generation["labels"] {
  const english = ENGLISH_LABELS;
  return {
    summary: or(labels.summary, english.summary),
    experience: or(labels.experience, english.experience),
    projects: or(labels.projects, english.projects),
    skills: or(labels.skills, english.skills),
    education: or(labels.education, english.education),
    present: or(labels.present, english.present),
    months: english.months.map((month, index) =>
      or(labels.months[index], month),
    ),
  };
}

/** "2023-03" → "Mar 2023", with the month word of `labels`. */
export function formatCvDate(ym: string, labels: Generation["labels"]): string {
  const [year, month] = ym.split("-");
  const index = Number(month) - 1;
  return `${or(labels.months[index], ENGLISH_LABELS.months[index] ?? "")} ${year}`;
}

/** An entry whose id the profile lacks is left out. */
function pick<S extends { sourceId: string }, T extends { id: string }>(
  selected: S[],
  items: T[],
): [S, T][] {
  return selected.flatMap((entry): [S, T][] => {
    const item = items.find(({ id }) => id === entry.sourceId);
    return item === undefined ? [] : [[entry, item]];
  });
}

export function buildCvDocument(
  profile: ProfileContent,
  gen: Generation,
  rewritten: string[],
): CvDocument {
  const { contact } = profile;
  const { cv } = gen;
  const labels = withFallbacks(gen.labels);
  const changed = new Set(rewritten);
  // Paths are those of `cvTexts`, which the rewritten flags use.
  // One line each: `cvPlainText` is read line by line (ATS keywords).
  const line = (path: string, text: string): CvLine => ({
    path,
    text: text.replace(/\s+/g, " ").trim(),
    rewritten: changed.has(path),
  });

  const experience = pick(cv.experience, profile.experience)
    .map(([{ sourceId, bullets }, { role, company, start, end }]) => {
      // A null end is Present; "" is an end the profile does not state.
      const until =
        end === null
          ? labels.present
          : end === ""
            ? ""
            : formatCvDate(end, labels);
      const from = start === null ? "" : formatCvDate(start, labels);
      return {
        title: join([role, company], " · "),
        dates: join([from, until], " – "),
        hasStart: start !== null,
        // Numbered before filtering, so the paths stay those of `cvTexts`.
        bullets: bullets
          .map(({ text }, index) =>
            line(`experience.${sourceId}.${index}`, text),
          )
          .filter(({ text }) => filled(text)),
      };
    })
    .filter(({ title, bullets }) => title !== "" || bullets.length > 0);
  // A project without a description would be a bare title.
  const projects = pick(cv.projects, profile.projects)
    .filter(([{ description }]) => filled(description.text))
    .map(([{ sourceId, description }, { name, technologies }]) => ({
      title: join([name, join(technologies, ", ")], " · "),
      description: line(`projects.${sourceId}`, description.text),
    }));
  const education = pick(cv.education, profile.education)
    .map(([, { degree, institution, startYear, endYear }]) => {
      const years = join([`${startYear ?? ""}`, `${endYear ?? ""}`], " – ");
      return join([degree, institution, years], " · ");
    })
    .filter(filled);
  // The profile's own spelling of each skill ("TypeScript" for "TS"), which
  // also drops stray spaces and line breaks.
  const skills = join(
    cv.skills.map(
      (skill) =>
        profile.skills.find(({ name }) => sameTerm(name, skill))?.name ?? skill,
    ),
    ", ",
  );

  // A section with nothing in it is left out, so no heading stands alone.
  const sections: CvDocument["sections"] = [];
  if (filled(cv.summary.text)) {
    sections.push({ kind: "summary", line: line("summary", cv.summary.text) });
  }
  if (experience.length > 0) {
    sections.push({ kind: "experience", entries: experience });
  }
  if (projects.length > 0) {
    sections.push({ kind: "projects", entries: projects });
  }
  if (skills !== "") sections.push({ kind: "skills", text: skills });
  if (education.length > 0) {
    sections.push({ kind: "education", entries: education });
  }

  return {
    language: gen.job.language,
    name: contact.fullName,
    headline: line("headline", cv.headline.text),
    contact: [
      contact.email,
      contact.phone,
      ...[
        contact.links.linkedin,
        contact.links.github,
        contact.links.portfolio,
      ].map((link) => (link ?? "").replace(/^https?:\/\//i, "")),
    ].filter(filled),
    hasEmailOrPhone: filled(contact.email) || filled(contact.phone),
    labels,
    sections,
  };
}

function sectionText(section: CvDocument["sections"][number]): string[] {
  switch (section.kind) {
    case "summary":
      return [section.line.text];
    case "experience":
      return section.entries.flatMap(({ title, dates, bullets }) => [
        title,
        dates,
        ...bullets.map(({ text }) => text),
      ]);
    case "projects":
      return section.entries.flatMap(({ title, description }) => [
        title,
        description.text,
      ]);
    case "skills":
      return [section.text];
    case "education":
      return section.entries;
  }
}

/** Everything the CV shows, one item per line, in document order. */
export function cvPlainText(doc: CvDocument): string {
  return join(
    [
      doc.name,
      doc.headline.text,
      join(doc.contact, " · "),
      ...doc.sections.flatMap((section) => [
        doc.labels[section.kind],
        ...sectionText(section),
      ]),
    ],
    "\n",
  );
}
