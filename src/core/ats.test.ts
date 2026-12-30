import { describe, expect, it } from "vitest";

import {
  AtsResultSchema,
  RequirementsSummarySchema,
} from "@/core/schemas/snapshot";
import {
  GenerationSchema,
  type Generation,
  type Keyword,
} from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";

import janeJson from "../../tests/fixtures/jane-example.profile.json";
import sparseJson from "../../tests/fixtures/sparse.profile.json";
import frontendEnJson from "../../tests/fixtures/generations/frontend-en.json";
import nurseEnJson from "../../tests/fixtures/generations/nurse-en.json";
import nurseJson from "../../tests/fixtures/nurse.profile.json";
import { atsLabel, scoreAts, summarizeRequirements } from "./ats";
import { buildCvDocument, type CvDocument } from "./cv-document";

const jane: ProfileContent = ProfileContentSchema.parse(janeJson);
const sparse: ProfileContent = ProfileContentSchema.parse(sparseJson);
const nurse: ProfileContent = ProfileContentSchema.parse(nurseJson);
const frontendEn: Generation = GenerationSchema.parse(frontendEnJson);
const nurseEn: Generation = GenerationSchema.parse(nurseEnJson);

const required = (term: string): Keyword => ({ term, importance: "required" });
const preferred = (term: string): Keyword => ({
  term,
  importance: "preferred",
});

const words = (count: number) => Array(count).fill("word").join(" ");
const line = (text: string) => ({ path: "p", text, rewritten: false });

type Section = CvDocument["sections"][number];

const experience = (
  bullets: string[] = ["Built components"],
  hasStart = true,
): Section => ({
  kind: "experience",
  entries: [
    { title: "Developer", dates: "2023", hasStart, bullets: bullets.map(line) },
  ],
});

/** A CV that passes every section and format rule. */
function goodDoc(change: Partial<CvDocument> = {}): CvDocument {
  return {
    language: "en",
    name: "Jane Example",
    headline: line("Developer"),
    contact: ["jane@example.com"],
    hasEmailOrPhone: true,
    labels: frontendEn.labels,
    sections: [
      { kind: "summary", line: line(words(300)) },
      experience(),
      { kind: "skills", text: "React, TypeScript" },
      { kind: "education", entries: ["B.Sc. Computer Science"] },
    ],
    ...change,
  };
}

/** `goodDoc` with the section of that kind replaced. */
const withSection = (section: Section) =>
  goodDoc({
    sections: goodDoc().sections.map((item) =>
      item.kind === section.kind ? section : item,
    ),
  });

/** A CV of exactly `count` words: the "Summary" heading and the rest. */
const docOfWords = (count: number) =>
  goodDoc({
    name: "",
    headline: line(""),
    contact: [],
    sections: [{ kind: "summary", line: line(words(count - 1)) }],
  });

const failed = (doc: CvDocument) => scoreAts(doc, []).format.failed;

describe("atsLabel", () => {
  it("has its thresholds at 70 and 85", () => {
    expect([0, 69, 70, 84, 85, 100].map(atsLabel)).toEqual([
      "needs_work",
      "needs_work",
      "good",
      "good",
      "strong",
      "strong",
    ]);
  });
});

describe("scoreAts keywords", () => {
  const keywords = [
    required("React"),
    required("TypeScript"),
    required("GraphQL"),
    preferred("Jane Example"),
  ];

  it("weighs required terms twice as much as preferred ones", () => {
    const result = scoreAts(goodDoc(), keywords);
    expect(result.keywords).toMatchObject({
      matched: 3,
      total: 4,
      missing: ["GraphQL"],
    });
    expect(result.keywords.score).toBeCloseTo(71.43, 2);
    expect(result.total).toBe(83);
    expect(result.label).toBe("good");
    expect(AtsResultSchema.parse(result)).toEqual(result);
  });

  it("scores 100 when there are no keywords", () => {
    expect(scoreAts(goodDoc(), []).keywords).toEqual({
      score: 100,
      matched: 0,
      total: 0,
      missing: [],
    });
  });

  it("lists missing required terms before preferred ones", () => {
    const result = scoreAts(goodDoc(), [
      preferred("AWS"),
      required("GraphQL"),
      preferred("Docker"),
      required("Rust"),
    ]);
    expect(result.keywords.missing).toEqual([
      "GraphQL",
      "Rust",
      "AWS",
      "Docker",
    ]);
  });

  it("matches aliases and whole words only", () => {
    const result = scoreAts(goodDoc(), [
      required("React.js"),
      required("Type"),
    ]);
    expect(result.keywords.missing).toEqual(["Type"]);
  });

  it("matches a term that Claude wrapped onto two lines", () => {
    const gen = structuredClone(nurseEn);
    gen.cv.summary.text = "Focused on patient\ncare";
    gen.cv.headline.text = "Nurse";
    gen.cv.experience = [];
    gen.cv.skills = [];
    const doc = buildCvDocument(nurse, gen, []);
    expect(scoreAts(doc, [required("patient care")]).keywords.missing).toEqual(
      [],
    );
  });

  it.each([
    ["required first", [required("React"), preferred("React.js")]],
    ["preferred first", [preferred("React.js"), required("React")]],
  ])("counts a repeated term once, as required (%s)", (_, repeated) => {
    const result = scoreAts(goodDoc(), [...repeated, preferred("GraphQL")]);
    expect(result.keywords).toMatchObject({
      matched: 1,
      total: 2,
      missing: ["GraphQL"],
    });
    expect(result.keywords.score).toBeCloseTo((2 / 3) * 100, 5);
  });

  it("lists a repeated missing term once, among the required ones", () => {
    const result = scoreAts(goodDoc(), [
      preferred("k8s"),
      preferred("AWS"),
      required("Kubernetes"),
    ]);
    expect(result.keywords).toMatchObject({
      total: 2,
      missing: ["Kubernetes", "AWS"],
    });
  });

  it("ignores blank and punctuation-only terms", () => {
    const result = scoreAts(goodDoc(), [
      required(""),
      required("  "),
      preferred("—"),
      required("React"),
    ]);
    expect(result.keywords).toEqual({
      score: 100,
      matched: 1,
      total: 1,
      missing: [],
    });
  });

  it("does not match a term across two lines of the CV", () => {
    const doc = goodDoc({ headline: line("Patient") });
    doc.contact = ["care@example.com"];
    doc.name = "Care Example";
    doc.sections = [{ kind: "skills", text: "Triage" }];
    expect(
      scoreAts(doc, [required("Example Patient")]).keywords.missing,
    ).toEqual(["Example Patient"]);
  });
});

describe("scoreAts sections", () => {
  it("passes a CV with all five", () => {
    expect(scoreAts(goodDoc(), []).sections).toEqual({
      score: 100,
      missing: [],
    });
  });

  it("names the section a sparse profile lacks", () => {
    const doc = buildCvDocument(sparse, frontendEn, []);
    expect(scoreAts(doc, []).sections).toEqual({
      score: 80,
      missing: ["education"],
    });
  });

  it.each([
    ["no name", { name: " " }],
    ["no email or phone", { hasEmailOrPhone: false }],
  ])("misses contact with %s", (_, change) => {
    expect(scoreAts(goodDoc(change), []).sections.missing).toEqual(["contact"]);
  });

  it("lists every missing section in order", () => {
    const doc = goodDoc({ name: "", sections: [] });
    expect(scoreAts(doc, []).sections).toEqual({
      score: 0,
      missing: ["contact", "summary", "experience", "skills", "education"],
    });
  });
});

describe("scoreAts format", () => {
  it("passes every rule on a good CV", () => {
    expect(scoreAts(goodDoc(), []).format).toEqual({ score: 100, failed: [] });
  });

  it("fails startDates when an entry has no start", () => {
    const doc = withSection(experience(["Built components"], false));
    expect(failed(doc)).toEqual(["startDates"]);
  });

  it("fails startDates for a profile entry with a null start", () => {
    const profile = structuredClone(jane);
    for (const item of profile.experience) item.start = null;
    const doc = buildCvDocument(profile, frontendEn, []);
    expect(failed(doc)).toContain("startDates");
  });

  it("allows bullets of 400 characters and no more", () => {
    expect(failed(withSection(experience(["a".repeat(400)])))).toEqual([]);
    expect(failed(withSection(experience(["a".repeat(401)])))).toEqual([
      "bulletLength",
    ]);
  });

  it.each([
    [249, ["wordCount"]],
    [250, []],
    [1000, []],
    [1001, ["wordCount"]],
  ])("checks the word count at %i", (count, expected) => {
    expect(failed(docOfWords(count))).toEqual(expected);
  });

  it("does not count separators as words", () => {
    const doc = docOfWords(249);
    doc.sections.push({ kind: "skills", text: "· – |" });
    doc.labels = { ...doc.labels, skills: "" };
    expect(failed(doc)).toContain("wordCount");
  });

  it.each<[string, Section]>([
    ["summary", { kind: "summary", line: line(" ") }],
    ["experience", { kind: "experience", entries: [] }],
    ["projects", { kind: "projects", entries: [] }],
    ["skills", { kind: "skills", text: "" }],
    ["education", { kind: "education", entries: [""] }],
  ])("fails emptySections for an empty %s section", (_, empty) => {
    const doc = goodDoc();
    doc.sections.push(empty, { kind: "summary", line: line(words(300)) });
    expect(failed(doc)).toEqual(["emptySections"]);
  });

  it("lists the failed rules in order and scores the rest", () => {
    const doc = goodDoc({
      sections: [
        experience(["a".repeat(401)], false),
        { kind: "skills", text: "" },
      ],
    });
    expect(scoreAts(doc, []).format).toEqual({
      score: 20,
      failed: ["startDates", "bulletLength", "wordCount", "emptySections"],
    });
  });
});

describe("scoreAts for a non-tech job", () => {
  it("scores the nurse CV", () => {
    const doc = buildCvDocument(nurse, nurseEn, []);
    const result = scoreAts(doc, nurseEn.keywords);
    expect(result.keywords).toMatchObject({
      matched: 5,
      total: 6,
      missing: ["ICU"],
    });
    expect(result.keywords.score).toBeCloseTo(90.91, 2);
    expect(result.sections).toEqual({ score: 100, missing: [] });
    // Far under 250 words.
    expect(result.format).toEqual({ score: 80, failed: ["wordCount"] });
    expect(result.total).toBe(92);
    expect(result.label).toBe("strong");
  });
});

describe("summarizeRequirements", () => {
  it.each([
    [frontendEn, { met: 1, partial: 2, missing: 2 }],
    [nurseEn, { met: 3, partial: 0, missing: 1 }],
  ])("counts each status", (generation, expected) => {
    const summary = summarizeRequirements(generation.requirements);
    expect(summary).toEqual(expected);
    expect(RequirementsSummarySchema.parse(summary)).toEqual(summary);
  });
});
