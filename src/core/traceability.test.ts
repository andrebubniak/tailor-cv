import { describe, expect, it } from "vitest";

import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";

import janeJson from "../../tests/fixtures/jane-example.profile.json";
import sparseJson from "../../tests/fixtures/sparse.profile.json";
import backendPtJson from "../../tests/fixtures/generations/backend-pt.json";
import frontendEnJson from "../../tests/fixtures/generations/frontend-en.json";
import noCompanyJson from "../../tests/fixtures/generations/no-company.json";
import {
  checkTraceability,
  cvTexts,
  sourceTexts,
  type Violation,
} from "./traceability";

const jane: ProfileContent = ProfileContentSchema.parse(janeJson);
const sparse: ProfileContent = ProfileContentSchema.parse(sparseJson);
const frontendEn: Generation = GenerationSchema.parse(frontendEnJson);

function clone(): Generation {
  return structuredClone(frontendEn);
}

function at<T>(items: T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`No item at ${index}`);
  return item;
}

const codeAndPath = ({ code, path }: Violation) => ({ code, path });

function expectViolation(gen: Generation, code: string, path: string) {
  expect(checkTraceability(jane, gen).map(codeAndPath)).toContainEqual({
    code,
    path,
  });
}

describe("checkTraceability on clean generations", () => {
  it.each([
    ["frontend-en", frontendEnJson],
    ["backend-pt", backendPtJson],
    ["no-company", noCompanyJson],
  ])("returns no violations for %s", (_name, json) => {
    expect(checkTraceability(jane, GenerationSchema.parse(json))).toEqual([]);
  });

  it("returns no violations for a sparse profile and an experience-only CV", () => {
    const gen = clone();
    gen.keywords = [{ term: "React", importance: "required" }];
    gen.requirements = [
      {
        id: "r1",
        text: "React",
        terms: ["React"],
        status: "met",
        evidenceIds: ["e1b1", "k1"],
        note: "",
      },
    ];
    gen.cv = {
      headline: { text: "Software Developer · React", sourceIds: ["e1", "k1"] },
      summary: {
        text: "Developer with 3 years of experience building React apps.",
        sourceIds: ["s1"],
      },
      experience: [
        {
          sourceId: "e1",
          bullets: [
            {
              text: "Built reusable React components used across 4 internal apps",
              sourceIds: ["e1b1"],
            },
          ],
        },
      ],
      projects: [],
      education: [],
      skills: ["React", "TypeScript"],
    };
    expect(checkTraceability(sparse, gen)).toEqual([]);
  });
});

describe("rule 1: ids exist and fit", () => {
  it("flags a cited id that is not in the profile", () => {
    const gen = clone();
    at(at(gen.cv.experience, 0).bullets, 0).sourceIds.push("e9b1");
    expectViolation(gen, "unknown_id", "experience.e1.0");
  });

  it("flags an experience entry that cites a project", () => {
    const gen = clone();
    at(gen.cv.experience, 0).sourceId = "p1";
    expectViolation(gen, "wrong_id_kind", "experience.p1");
  });

  it("flags project and education entries of the wrong kind or unknown", () => {
    const gen = clone();
    at(gen.cv.projects, 0).sourceId = "e1";
    gen.cv.education = [{ sourceId: "d9" }];
    const found = checkTraceability(jane, gen).map(codeAndPath);
    expect(found).toContainEqual({
      code: "wrong_id_kind",
      path: "projects.e1",
    });
    expect(found).toContainEqual({ code: "unknown_id", path: "education.d9" });
  });

  it("flags an unknown evidence id", () => {
    const gen = clone();
    at(gen.requirements, 0).evidenceIds.push("k99");
    expectViolation(gen, "unknown_id", "requirements.r1");
  });
});

describe("rule 2: skills subset", () => {
  it("flags a skill that is not in the profile", () => {
    const gen = clone();
    gen.cv.skills.push("GraphQL");
    expectViolation(gen, "skill_not_in_profile", "skills.6");
  });

  it("matches skills by normalised term", () => {
    const gen = clone();
    gen.cv.skills = ["ReactJS", "node", "typescript"];
    expect(checkTraceability(jane, gen)).toEqual([]);
  });
});

describe("rule 3: missing stays out", () => {
  it("flags a missing requirement's term in a bullet", () => {
    const gen = clone();
    at(at(gen.cv.experience, 0).bullets, 0).text += " and GraphQL";
    expectViolation(gen, "missing_term_in_cv", "experience.e1.0");
  });

  it("flags a missing requirement's term in the skills", () => {
    const gen = clone();
    gen.cv.skills.push("AWS");
    expectViolation(gen, "missing_term_in_cv", "skills.6");
  });
});

describe("rule 4: no new JD terms", () => {
  it("flags a job keyword in the CV that the profile never mentions", () => {
    const gen = clone();
    gen.keywords.push({ term: "Storybook", importance: "preferred" });
    gen.cv.summary.text += " Uses Storybook.";
    expectViolation(gen, "jd_term_not_in_profile", "summary");
  });

  it("accepts a job keyword that the profile mentions", () => {
    const gen = clone();
    gen.keywords.push({ term: "PostgreSQL", importance: "preferred" });
    at(gen.cv.projects, 0).description.text += " and Postgres";
    expect(checkTraceability(jane, gen)).toEqual([]);
  });
});

describe("rule 5: numbers are sourced", () => {
  it("flags a number that is not in the cited sources", () => {
    const gen = clone();
    const bullet = at(at(gen.cv.experience, 0).bullets, 1);
    bullet.text = bullet.text.replace("30%", "45%");
    expect(checkTraceability(jane, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_number", path: "experience.e1.1" },
    ]);
  });

  it("accepts a number that is in a cited source", () => {
    const gen = clone();
    expect(at(at(gen.cv.experience, 0).bullets, 0).text).toContain(
      "4 internal apps",
    );
    expect(checkTraceability(jane, gen)).toEqual([]);
  });

  it("flags a number that only an uncited source has", () => {
    const gen = clone();
    at(at(gen.cv.experience, 0).bullets, 1).sourceIds = ["e1b1"];
    expectViolation(gen, "unsourced_number", "experience.e1.1");
  });

  it("compares numbers by value across locales", () => {
    const profile = structuredClone(jane);
    at(at(profile.experience, 0).bullets, 1).text =
      "Served 1,200 users and made builds 1.5x faster";
    const gen = clone();
    at(at(gen.cv.experience, 0).bullets, 1).text =
      "Atendeu 1.200 usuários e deixou os builds 1,5x mais rápidos";
    expect(checkTraceability(profile, gen)).toEqual([]);
  });

  it("accepts years from a cited experience or education entry", () => {
    const gen = clone();
    gen.cv.summary = {
      text: "Developer at Example Corp since 2023, B.Sc. finished in 2022.",
      sourceIds: ["e1", "d1"],
    };
    expect(checkTraceability(jane, gen)).toEqual([]);
  });
});

describe("rule 6: evidence consistency", () => {
  it("flags a met requirement without evidence", () => {
    const gen = clone();
    at(gen.requirements, 0).evidenceIds = [];
    expectViolation(gen, "evidence_missing", "requirements.r1");
  });

  it("flags a missing requirement with evidence", () => {
    const gen = clone();
    at(gen.requirements, 3).evidenceIds = ["k1"];
    expectViolation(gen, "evidence_on_missing", "requirements.r4");
  });
});

describe("rule 7: structure", () => {
  it("flags a duplicate experience entry", () => {
    const gen = clone();
    gen.cv.experience.push(structuredClone(at(gen.cv.experience, 0)));
    expectViolation(gen, "duplicate_entry", "experience.e1");
  });

  it("flags a CV with no experience and no projects", () => {
    const gen = clone();
    gen.cv.experience = [];
    gen.cv.projects = [];
    expectViolation(gen, "empty_cv", "cv");
  });

  it("flags a text that cites nothing", () => {
    const gen = clone();
    at(at(gen.cv.experience, 0).bullets, 2).sourceIds = [];
    expectViolation(gen, "uncited_text", "experience.e1.2");
  });
});

describe("checkTraceability output", () => {
  it("collects every violation in a stable order", () => {
    const gen = clone();
    gen.cv.skills.push("GraphQL");
    at(gen.requirements, 0).evidenceIds = [];
    at(at(gen.cv.experience, 0).bullets, 2).sourceIds = [];
    const first = checkTraceability(jane, gen);
    expect(first.map(codeAndPath)).toEqual([
      { code: "skill_not_in_profile", path: "skills.6" },
      { code: "missing_term_in_cv", path: "skills.6" },
      { code: "jd_term_not_in_profile", path: "skills.6" },
      { code: "evidence_missing", path: "requirements.r1" },
      { code: "uncited_text", path: "experience.e1.2" },
    ]);
    expect(checkTraceability(jane, gen)).toEqual(first);
    for (const violation of first) expect(violation.detail).not.toBe("");
  });
});

describe("cvTexts", () => {
  it("lists every CV text with its path", () => {
    expect(cvTexts(frontendEn).map(({ path }) => path)).toEqual([
      "headline",
      "summary",
      "experience.e1.0",
      "experience.e1.1",
      "experience.e1.2",
      "experience.e2.0",
      "projects.p1",
      "skills.0",
      "skills.1",
      "skills.2",
      "skills.3",
      "skills.4",
      "skills.5",
    ]);
    expect(at(cvTexts(frontendEn), 6)).toEqual({
      path: "projects.p1",
      text: "Course and student management with role-based access, built with React",
      sourceIds: ["p1d", "p1"],
    });
    expect(at(cvTexts(frontendEn), 7)).toEqual({
      path: "skills.0",
      text: "React",
      sourceIds: [],
    });
  });
});

describe("sourceTexts", () => {
  it("maps each id kind to the text it covers", () => {
    expect(sourceTexts(jane, "s1")).toEqual([
      "Frontend developer with 3 years of experience building React and TypeScript apps.",
    ]);
    expect(sourceTexts(jane, "e2")).toEqual([
      "IT Intern",
      "Sample Labs",
      "2022-01",
      "2023-02",
    ]);
    expect(sourceTexts(jane, "e1b2")).toEqual([
      "Moved data fetching to the server, cutting page load time by 30%",
    ]);
    expect(sourceTexts(jane, "p1")).toEqual([
      "LMS platform",
      "NestJS",
      "React",
      "PostgreSQL",
    ]);
    expect(sourceTexts(jane, "p1d")).toEqual([
      "Course and student management with role-based access",
    ]);
    expect(sourceTexts(jane, "d1")).toEqual([
      "B.Sc. Computer Science",
      "Example University",
      "2018",
      "2022",
    ]);
    expect(sourceTexts(jane, "k3")).toEqual(["Next.js"]);
    expect(sourceTexts(jane, "e9")).toBeUndefined();
    expect(sourceTexts(jane, "b1")).toBeUndefined();
  });

  it("skips missing dates and treats a null end as Present", () => {
    const profile = structuredClone(jane);
    at(profile.experience, 0).start = null;
    at(profile.education, 0).startYear = null;
    expect(sourceTexts(profile, "e1")).toEqual([
      "Software Developer",
      "Example Corp",
    ]);
    expect(sourceTexts(profile, "d1")).toEqual([
      "B.Sc. Computer Science",
      "Example University",
      "2022",
    ]);
  });
});
