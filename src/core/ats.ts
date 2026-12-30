// ATS score of the CV view-model, and the requirement counts (see README: The
// ATS score). Pure: Claude extracts the keywords and statuses, this code does
// the arithmetic.

import { cvPlainText, type CvDocument } from "@/core/cv-document";
import { containsTerm, sameTerm } from "@/core/normalize";
import type { Keyword, Requirement } from "@/core/schemas/ai";
import type {
  AtsLabel,
  AtsResult,
  FormatRule,
  RequirementsSummary,
  SectionName,
} from "@/core/schemas/snapshot";

const KEYWORD_WEIGHT = { required: 2, preferred: 1 };
const MAX_BULLET_LENGTH = 400;
const MIN_WORDS = 250;
const MAX_WORDS = 1000;

type Section = CvDocument["sections"][number];

const filled = (value: string) => value.trim() !== "";

function find<K extends Section["kind"]>(doc: CvDocument, kind: K) {
  return doc.sections.find(
    (section): section is Extract<Section, { kind: K }> =>
      section.kind === kind,
  );
}

// Listed in the order their missing names are reported.
const SECTION_CHECKS: Record<SectionName, (doc: CvDocument) => boolean> = {
  contact: (doc) => filled(doc.name) && doc.hasEmailOrPhone,
  summary: (doc) => find(doc, "summary") !== undefined,
  experience: (doc) => (find(doc, "experience")?.entries.length ?? 0) > 0,
  skills: (doc) => filled(find(doc, "skills")?.text ?? ""),
  education: (doc) => (find(doc, "education")?.entries.length ?? 0) > 0,
};

/** Words with a letter or digit, so the "·" and "–" separators do not count. */
function countWords(text: string): number {
  return text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

function hasContent(section: Section): boolean {
  switch (section.kind) {
    case "summary":
      return filled(section.line.text);
    case "skills":
      return filled(section.text);
    case "experience":
      return (
        section.entries.length > 0 &&
        section.entries.every(
          ({ title, bullets }) =>
            filled(title) || bullets.some(({ text }) => filled(text)),
        )
      );
    case "projects":
      return (
        section.entries.length > 0 &&
        section.entries.every(({ description }) => filled(description.text))
      );
    case "education":
      return section.entries.length > 0 && section.entries.every(filled);
  }
}

// Listed in priority order: the first failed rule is the one shown.
const FORMAT_CHECKS: Record<FormatRule, (doc: CvDocument) => boolean> = {
  // Single column without tables or images: the view-model cannot express
  // anything else.
  layout: () => true,
  startDates: (doc) =>
    (find(doc, "experience")?.entries ?? []).every(({ hasStart }) => hasStart),
  bulletLength: (doc) =>
    (find(doc, "experience")?.entries ?? []).every(({ bullets }) =>
      bullets.every(({ text }) => text.length <= MAX_BULLET_LENGTH),
    ),
  wordCount: (doc) => {
    const count = countWords(cvPlainText(doc));
    return count >= MIN_WORDS && count <= MAX_WORDS;
  },
  emptySections: (doc) => doc.sections.every(hasContent),
};

/** The names whose check fails, and the share that passes, out of 100. */
function runChecks<K extends string>(
  checks: Record<K, (doc: CvDocument) => boolean>,
  doc: CvDocument,
): { score: number; failed: K[] } {
  const names = Object.keys(checks) as K[];
  const failed = names.filter((name) => !checks[name](doc));
  return {
    score: ((names.length - failed.length) / names.length) * 100,
    failed,
  };
}

/**
 * The terms worth scoring: none that can never match (blank, punctuation only),
 * and each once, with its higher importance.
 */
function distinct(keywords: Keyword[]): Keyword[] {
  const kept: Keyword[] = [];
  for (const keyword of keywords) {
    if (!containsTerm(keyword.term, keyword.term)) continue;
    const index = kept.findIndex(({ term }) => sameTerm(term, keyword.term));
    const same = kept[index];
    if (same === undefined) kept.push(keyword);
    else if (
      KEYWORD_WEIGHT[keyword.importance] > KEYWORD_WEIGHT[same.importance]
    ) {
      kept[index] = keyword;
    }
  }
  return kept;
}

function scoreKeywords(
  doc: CvDocument,
  keywords: Keyword[],
): AtsResult["keywords"] {
  // Line by line, so a term never matches across lines.
  const lines = cvPlainText(doc).split("\n");
  const unmatched = keywords.filter(
    ({ term }) => !lines.some((line) => containsTerm(line, term)),
  );
  const weigh = (list: Keyword[]) =>
    list.reduce((sum, { importance }) => sum + KEYWORD_WEIGHT[importance], 0);
  const total = weigh(keywords);
  return {
    score: total === 0 ? 100 : ((total - weigh(unmatched)) / total) * 100,
    matched: keywords.length - unmatched.length,
    total: keywords.length,
    missing: unmatched
      .toSorted(
        (a, b) => KEYWORD_WEIGHT[b.importance] - KEYWORD_WEIGHT[a.importance],
      )
      .map(({ term }) => term),
  };
}

export function atsLabel(total: number): AtsLabel {
  if (total >= 85) return "strong";
  return total >= 70 ? "good" : "needs_work";
}

export function scoreAts(doc: CvDocument, keywords: Keyword[]): AtsResult {
  const keywordScore = scoreKeywords(doc, distinct(keywords));
  const sections = runChecks(SECTION_CHECKS, doc);
  const format = runChecks(FORMAT_CHECKS, doc);
  // Whole weights, so that an exact half is not lost to 0.6 × K in floating point.
  const total = Math.round(
    (60 * keywordScore.score + 25 * sections.score + 15 * format.score) / 100,
  );
  return {
    total,
    label: atsLabel(total),
    keywords: keywordScore,
    sections: { score: sections.score, missing: sections.failed },
    format,
  };
}

export function summarizeRequirements(
  requirements: Requirement[],
): RequirementsSummary {
  const summary = { met: 0, partial: 0, missing: 0 };
  for (const { status } of requirements) summary[status] += 1;
  return summary;
}
