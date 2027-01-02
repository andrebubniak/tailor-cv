// Traceability checker: the no-fabrication rule, enforced by code (see README:
// The no-fabrication rule). Pure: takes the profile and Claude's generation,
// returns every violation.

import {
  containsTerm,
  extractNumbers,
  numberKey,
  sameTerm,
} from "@/core/normalize";
import { extractNames, isAllowedName } from "@/core/names";
import type { Generation } from "@/core/schemas/ai";
import type { ProfileContent } from "@/core/schemas/profile";

export const VIOLATION_CODES = [
  "unknown_id",
  "wrong_id_kind",
  "skill_not_in_profile",
  "missing_term_in_cv",
  "jd_term_not_in_profile",
  "unsourced_number",
  "unsourced_name",
  "evidence_missing",
  "evidence_on_missing",
  "duplicate_entry",
  "empty_cv",
  "uncited_text",
  "cross_entry_citation",
  "missing_without_terms",
] as const;

export type ViolationCode = (typeof VIOLATION_CODES)[number];

/** `detail` is a short English line for logs and the retry prompt; the UI shows codes. */
export type Violation = { code: ViolationCode; path: string; detail: string };

export type CvTextItem = { path: string; text: string; sourceIds: string[] };

/**
 * Every text of the CV with its path, in document order. Skills cite nothing
 * (rule 2 ties them to the profile), so their `sourceIds` are empty.
 */
export function cvTexts(gen: Generation): CvTextItem[] {
  const { cv } = gen;
  return [
    { path: "headline", ...cv.headline },
    { path: "summary", ...cv.summary },
    ...cv.experience.flatMap(({ sourceId, bullets }) =>
      bullets.map((bullet, index) => ({
        path: `experience.${sourceId}.${index}`,
        ...bullet,
      })),
    ),
    ...cv.projects.map(({ sourceId, description }) => ({
      path: `projects.${sourceId}`,
      ...description,
    })),
    ...cv.skills.map((text, index) => ({
      path: `skills.${index}`,
      text,
      sourceIds: [],
    })),
  ];
}

/**
 * The headings and date words Claude writes, with their paths. They cite
 * nothing, so any number in them is unsourced.
 */
export function labelTexts(gen: Generation): CvTextItem[] {
  const { months, ...headings } = gen.labels;
  return [
    ...Object.entries(headings).map(([key, text]) => ({
      path: `labels.${key}`,
      text,
      sourceIds: [],
    })),
    ...months.map((text, index) => ({
      path: `labels.months.${index}`,
      text,
      sourceIds: [],
    })),
  ];
}

const MONTH_LABEL = /^labels\.months\.(\d+)$/u;

/** For the path of month label i: the number keys of month i + 1 ("1", "01"). */
function monthNumberKeys(path: string): string[] {
  const match = MONTH_LABEL.exec(path);
  if (match === null) return [];
  const month = String(Number(match[1]) + 1);
  return [month, month.padStart(2, "0")].map(numberKey);
}

type SourceKind =
  | "summary"
  | "experience"
  | "bullet"
  | "project"
  | "description"
  | "education"
  | "skill";

type Source = {
  kind: SourceKind;
  /** The profile text the id covers. */
  texts: string[];
  /** The number keys it sources (rule 5). */
  numbers: Set<string>;
  /** For an experience or bullet id: the experience id it belongs to. */
  experienceId?: string;
  /** For a project or description id: the project id it belongs to. */
  projectId?: string;
};

function present<T>(value: T | null): value is T {
  return value !== null;
}

/** A start or end date that is stated: not null (unknown, or Present) or "". */
const stated = (date: string | null): date is string =>
  date !== null && date !== "";

const numberKeys = (text: string) => extractNumbers(text).map(numberKey);

function source(
  kind: SourceKind,
  texts: string[],
  numberTexts: string[] = texts,
  owner: Pick<Source, "experienceId" | "projectId"> = {},
): Source {
  return {
    kind,
    texts,
    numbers: new Set(numberTexts.flatMap(numberKeys)),
    ...owner,
  };
}

/**
 * The profile text each id stands for. An experience id covers its role,
 * company and dates (not its bullets); a project id its name and technologies
 * (not its description); an education id its degree, institution and years.
 * Missing dates are left out; a null end date means Present and an empty one
 * is not stated. An experience
 * date sources its year only: a month ("2021-10") is not a count of anything.
 */
export function indexSources(profile: ProfileContent): Map<string, Source> {
  const sources = new Map<string, Source>();
  const { summary } = profile;
  sources.set(summary.id, source("summary", [summary.text]));
  for (const item of profile.experience) {
    const dates = [item.start, item.end].filter(stated);
    const years = dates.map((date) => date.slice(0, 4));
    sources.set(
      item.id,
      source(
        "experience",
        [item.role, item.company, ...dates],
        [item.role, item.company, ...years],
        { experienceId: item.id },
      ),
    );
    for (const bullet of item.bullets) {
      sources.set(
        bullet.id,
        source("bullet", [bullet.text], [bullet.text], {
          experienceId: item.id,
        }),
      );
    }
  }
  for (const item of profile.projects) {
    const owner = { projectId: item.id };
    const names = [item.name, ...item.technologies];
    sources.set(item.id, source("project", names, names, owner));
    const { id, text } = item.description;
    sources.set(id, source("description", [text], [text], owner));
  }
  for (const item of profile.education) {
    const years = [item.startYear, item.endYear].filter(present).map(String);
    sources.set(
      item.id,
      source("education", [item.degree, item.institution, ...years]),
    );
  }
  for (const skill of profile.skills) {
    sources.set(skill.id, source("skill", [skill.name]));
  }
  return sources;
}

/** The profile texts that `id` covers, or undefined when the profile has no such id. */
export function sourceTexts(
  profile: ProfileContent,
  id: string,
): string[] | undefined {
  return indexSources(profile).get(id)?.texts;
}

export function checkTraceability(
  profile: ProfileContent,
  gen: Generation,
): Violation[] {
  const sources = indexSources(profile);
  const cvItems = cvTexts(gen);
  const citedTexts = cvItems.filter(({ path }) => !path.startsWith("skills."));
  // Headings and date words are checked like CV text, with no sources.
  const labels = labelTexts(gen);
  const texts = [...cvItems, ...labels];
  const { cv, requirements, keywords } = gen;
  const violations: Violation[] = [];
  const add = (code: ViolationCode, path: string, detail: string) =>
    violations.push({ code, path, detail });

  // 1. Ids exist and fit. CV texts and evidence may cite any kind of profile item.
  const checkId = (id: string, path: string, kind?: SourceKind) => {
    const source = sources.get(id);
    if (source === undefined) {
      add("unknown_id", path, `"${id}" is not an id in the profile`);
    } else if (kind !== undefined && source.kind !== kind) {
      add("wrong_id_kind", path, `"${id}" is a ${source.kind}, not ${kind}`);
    }
  };
  for (const { path, sourceIds } of citedTexts) {
    for (const id of sourceIds) checkId(id, path);
  }
  for (const { sourceId } of cv.experience) {
    checkId(sourceId, `experience.${sourceId}`, "experience");
  }
  // A job's lines may cite only that job among experience ids, so an
  // achievement cannot move to another employer.
  for (const { sourceId, bullets } of cv.experience) {
    bullets.forEach(({ sourceIds }, index) => {
      for (const id of sourceIds) {
        const owner = sources.get(id)?.experienceId;
        if (owner !== undefined && owner !== sourceId) {
          add(
            "cross_entry_citation",
            `experience.${sourceId}.${index}`,
            `"${id}" belongs to ${owner}, not ${sourceId}`,
          );
        }
      }
    });
  }
  for (const { sourceId } of cv.projects) {
    checkId(sourceId, `projects.${sourceId}`, "project");
  }
  // Likewise, a project's description may cite only that project among
  // project ids.
  for (const { sourceId, description } of cv.projects) {
    for (const id of description.sourceIds) {
      const owner = sources.get(id)?.projectId;
      if (owner !== undefined && owner !== sourceId) {
        add(
          "cross_entry_citation",
          `projects.${sourceId}`,
          `"${id}" belongs to ${owner}, not ${sourceId}`,
        );
      }
    }
  }
  for (const { sourceId } of cv.education) {
    checkId(sourceId, `education.${sourceId}`, "education");
  }
  for (const { id, evidenceIds } of requirements) {
    for (const evidenceId of evidenceIds) {
      checkId(evidenceId, `requirements.${id}`);
    }
  }

  // 2. Skills subset.
  cv.skills.forEach((skill, index) => {
    if (!profile.skills.some(({ name }) => sameTerm(name, skill))) {
      add(
        "skill_not_in_profile",
        `skills.${index}`,
        `skill "${skill}" is not in the profile`,
      );
    }
  });

  // 3. Missing stays out. A missing requirement with no terms would skip the check.
  for (const { id, status, terms } of requirements) {
    // A term that normalises to nothing ("—", "()") never matches, not even itself.
    if (
      status === "missing" &&
      !terms.some((term) => containsTerm(term, term))
    ) {
      add(
        "missing_without_terms",
        `requirements.${id}`,
        `missing requirement ${id} lists no terms`,
      );
    }
  }
  const missingTerms = requirements
    .filter(({ status }) => status === "missing")
    .flatMap(({ id, terms }) => terms.map((term) => ({ id, term })));
  for (const { path, text } of texts) {
    for (const { id, term } of missingTerms) {
      if (containsTerm(text, term)) {
        add(
          "missing_term_in_cv",
          path,
          `"${term}" of missing requirement ${id} is in the CV`,
        );
      }
    }
  }

  // 4. No new job description terms: keywords and every requirement's terms,
  // whatever its status. Each profile text is matched on its own, so a phrase
  // never spans two items.
  const profileTexts = [...sources.values()].flatMap(({ texts }) => texts);
  const jobTerms = [
    ...keywords.map(({ term }) => term),
    ...requirements.flatMap(({ terms }) => terms),
  ];
  const unknownTerms = jobTerms
    .filter((term, index) =>
      jobTerms.slice(0, index).every((earlier) => !sameTerm(earlier, term)),
    )
    .filter((term) => !profileTexts.some((text) => containsTerm(text, term)));
  for (const { path, text } of texts) {
    for (const term of unknownTerms) {
      if (containsTerm(text, term)) {
        add(
          "jd_term_not_in_profile",
          path,
          `job term "${term}" is in the CV but not in the profile`,
        );
      }
    }
  }

  // 5. Numbers are sourced, compared by value ("1,5x" = "1.5x", "twelve" =
  // "12"). Number words are read in the CV's language; a label is read for
  // digits only, since a short month name can be a number word (Portuguese
  // "dez." for December). A month label may carry its own month number ("10月"
  // for October).
  const language = gen.job.language;
  for (const { path, text, sourceIds } of [...citedTexts, ...labels]) {
    const sourced = new Set([
      ...sourceIds.flatMap((id) => [...(sources.get(id)?.numbers ?? [])]),
      ...monthNumberKeys(path),
    ]);
    const words = path.startsWith("labels.") ? "none" : language;
    for (const number of extractNumbers(text, words)) {
      if (!sourced.has(numberKey(number))) {
        add(
          "unsourced_number",
          path,
          `"${number}" is not in the cited sources (${sourceIds.join(", ") || "none"})`,
        );
      }
    }
  }

  // 5b. Names are sourced: every name-like word Claude writes (an employer, a
  // certification, a tool, a place) appears somewhere in the profile. The
  // whole profile counts, not only the cited sources, and so do the CV's own
  // labels and a short list of words any CV may use. A word of a job term that
  // the text contains is left to rules 3 and 4, which already check it.
  const namedTexts = [...profileTexts, profile.contact.fullName];
  const labelTextsOnly = labels.map(({ text }) => text);
  const knownName = (name: string, jobTermsHere: string[]) =>
    isAllowedName(name) ||
    namedTexts.some((text) => containsTerm(text, name)) ||
    labelTextsOnly.some((text) => containsTerm(text, name)) ||
    jobTermsHere.some((term) => containsTerm(term, name));
  for (const { path, text } of citedTexts) {
    const jobTermsHere = jobTerms.filter((term) => containsTerm(text, term));
    const flagged: string[] = [];
    for (const name of extractNames(text, language)) {
      if (
        !knownName(name, jobTermsHere) &&
        !flagged.some((earlier) => sameTerm(earlier, name))
      ) {
        flagged.push(name);
        add("unsourced_name", path, `name "${name}" is not in the profile`);
      }
    }
  }

  // 6. Evidence consistency.
  for (const { id, status, evidenceIds } of requirements) {
    if (status !== "missing" && evidenceIds.length === 0) {
      add(
        "evidence_missing",
        `requirements.${id}`,
        `${status} requirement ${id} cites no evidence`,
      );
    } else if (status === "missing" && evidenceIds.length > 0) {
      add(
        "evidence_on_missing",
        `requirements.${id}`,
        `missing requirement ${id} cites evidence`,
      );
    }
  }

  // 7. Structure.
  const sections = [
    ["experience", cv.experience],
    ["projects", cv.projects],
    ["education", cv.education],
  ] as const;
  for (const [section, entries] of sections) {
    const seen = new Set<string>();
    for (const { sourceId } of entries) {
      if (seen.has(sourceId)) {
        add(
          "duplicate_entry",
          `${section}.${sourceId}`,
          `${sourceId} appears more than once in ${section}`,
        );
      }
      seen.add(sourceId);
    }
  }
  if (cv.experience.length === 0 && cv.projects.length === 0) {
    add("empty_cv", "cv", "the CV has no experience and no projects");
  }
  for (const { path, text, sourceIds } of citedTexts) {
    // An empty text states nothing, so it needs no source.
    if (sourceIds.length === 0 && text.trim() !== "") {
      add("uncited_text", path, "the text cites no profile id");
    }
  }

  return violations;
}
