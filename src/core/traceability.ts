// Traceability checker (spec §9.5): the no-fabrication rule, enforced by code.
// Pure: takes the profile and Claude's generation, returns every violation.

import {
  containsTerm,
  extractNumbers,
  numberKey,
  sameTerm,
} from "@/core/normalize";
import type { Generation } from "@/core/schemas/ai";
import type { ProfileContent } from "@/core/schemas/profile";

export type ViolationCode =
  | "unknown_id"
  | "wrong_id_kind"
  | "skill_not_in_profile"
  | "missing_term_in_cv"
  | "jd_term_not_in_profile"
  | "unsourced_number"
  | "evidence_missing"
  | "evidence_on_missing"
  | "duplicate_entry"
  | "empty_cv"
  | "uncited_text";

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

type SourceKind =
  | "summary"
  | "experience"
  | "bullet"
  | "project"
  | "description"
  | "education"
  | "skill";

type Source = { kind: SourceKind; texts: string[] };

function present<T>(value: T | null): value is T {
  return value !== null;
}

/**
 * The profile text each id stands for. An experience id covers its role,
 * company and dates (not its bullets); a project id its name and technologies
 * (not its description); an education id its degree, institution and years.
 * Missing dates are left out; a null end date means Present.
 */
function indexSources(profile: ProfileContent): Map<string, Source> {
  const sources = new Map<string, Source>();
  sources.set(profile.summary.id, {
    kind: "summary",
    texts: [profile.summary.text],
  });
  for (const item of profile.experience) {
    sources.set(item.id, {
      kind: "experience",
      texts: [item.role, item.company, item.start, item.end].filter(present),
    });
    for (const bullet of item.bullets) {
      sources.set(bullet.id, { kind: "bullet", texts: [bullet.text] });
    }
  }
  for (const item of profile.projects) {
    sources.set(item.id, {
      kind: "project",
      texts: [item.name, ...item.technologies],
    });
    sources.set(item.description.id, {
      kind: "description",
      texts: [item.description.text],
    });
  }
  for (const item of profile.education) {
    sources.set(item.id, {
      kind: "education",
      texts: [
        item.degree,
        item.institution,
        ...[item.startYear, item.endYear].filter(present).map(String),
      ],
    });
  }
  for (const skill of profile.skills) {
    sources.set(skill.id, { kind: "skill", texts: [skill.name] });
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

const numberKeys = (text: string) => extractNumbers(text).map(numberKey);

export function checkTraceability(
  profile: ProfileContent,
  gen: Generation,
): Violation[] {
  const sources = indexSources(profile);
  const texts = cvTexts(gen);
  const citedTexts = texts.filter(({ path }) => !path.startsWith("skills."));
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
  for (const { sourceId } of cv.projects) {
    checkId(sourceId, `projects.${sourceId}`, "project");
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

  // 3. Missing stays out.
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

  // 4. No new job description terms. Each profile text is matched on its own,
  // so a phrase never spans two items.
  const profileTexts = [...sources.values()].flatMap(({ texts }) => texts);
  const unknownTerms = keywords
    .map(({ term }) => term)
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

  // 5. Numbers are sourced, compared by value ("1,5x" = "1.5x").
  for (const { path, text, sourceIds } of citedTexts) {
    const sourced = new Set(
      sourceIds.flatMap((id) =>
        (sources.get(id)?.texts ?? []).flatMap(numberKeys),
      ),
    );
    for (const number of extractNumbers(text)) {
      if (!sourced.has(numberKey(number))) {
        add(
          "unsourced_number",
          path,
          `"${number}" is not in the cited sources (${sourceIds.join(", ") || "none"})`,
        );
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
