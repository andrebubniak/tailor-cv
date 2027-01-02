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
import nurseEnJson from "../../tests/fixtures/generations/nurse-en.json";
import nurseJson from "../../tests/fixtures/nurse.profile.json";
import { extractNames } from "./names";
import {
  checkTraceability,
  cvTexts,
  indexSources,
  type Violation,
} from "./traceability";

const jane: ProfileContent = ProfileContentSchema.parse(janeJson);
const sparse: ProfileContent = ProfileContentSchema.parse(sparseJson);
const nurse: ProfileContent = ProfileContentSchema.parse(nurseJson);
const frontendEn: Generation = GenerationSchema.parse(frontendEnJson);
const nurseEn: Generation = GenerationSchema.parse(nurseEnJson);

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

  it("returns no violations for a non-tech profile (nurse-en)", () => {
    expect(checkTraceability(nurse, nurseEn)).toEqual([]);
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

describe("rule 1b: a job's lines cite only that job", () => {
  it("flags a bullet under one job that cites another job's bullet", () => {
    const gen = clone();
    at(gen.cv.experience, 1).bullets.push({
      text: "Cut page load time by 30%",
      sourceIds: ["e1b2"],
    });
    expect(checkTraceability(jane, gen).map(codeAndPath)).toEqual([
      { code: "cross_entry_citation", path: "experience.e2.1" },
    ]);
  });

  it("flags a bullet under one job that cites another job", () => {
    const gen = clone();
    at(at(gen.cv.experience, 1).bullets, 0).sourceIds.push("e1");
    expectViolation(gen, "cross_entry_citation", "experience.e2.0");
  });

  it.each(["p2", "p2d"])(
    "flags a project description that cites another project (%s)",
    (id) => {
      const profile = structuredClone(jane);
      profile.projects.push({
        id: "p2",
        name: "Shop",
        technologies: [],
        description: { id: "p2d", text: "Online shop" },
      });
      const gen = clone();
      at(gen.cv.projects, 0).description.sourceIds.push(id);
      expect(checkTraceability(profile, gen).map(codeAndPath)).toEqual([
        { code: "cross_entry_citation", path: "projects.p1" },
      ]);
    },
  );

  it("lets a project cite the summary, skills, jobs and education", () => {
    const gen = clone();
    at(gen.cv.projects, 0).description.sourceIds.push(
      "s1",
      "k1",
      "e1",
      "e1b1",
      "d1",
    );
    expect(checkTraceability(jane, gen)).toEqual([]);
  });

  it("lets a job's lines cite the summary, skills, projects and education", () => {
    const gen = clone();
    at(at(gen.cv.experience, 1).bullets, 0).sourceIds.push(
      "s1",
      "k1",
      "p1",
      "p1d",
      "d1",
      "e2",
    );
    expect(checkTraceability(jane, gen)).toEqual([]);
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

describe("rule 3 on a non-tech CV", () => {
  it("flags a missing requirement's term in a nurse's bullet", () => {
    const gen = structuredClone(nurseEn);
    at(at(gen.cv.experience, 0).bullets, 1).text += " in the ICU";
    expect(checkTraceability(nurse, gen).map(codeAndPath)).toContainEqual({
      code: "missing_term_in_cv",
      path: "experience.e1.1",
    });
  });

  it("flags a missing requirement whose only term is punctuation", () => {
    const gen = clone();
    at(gen.requirements, 3).terms = ["—"];
    expect(checkTraceability(jane, gen).map(codeAndPath)).toEqual([
      { code: "missing_without_terms", path: "requirements.r4" },
    ]);
  });

  it("flags a missing requirement with no terms", () => {
    const gen = clone();
    at(gen.requirements, 3).terms = [];
    expect(checkTraceability(jane, gen).map(codeAndPath)).toEqual([
      { code: "missing_without_terms", path: "requirements.r4" },
    ]);
  });
});

describe("rule 4: no new JD terms", () => {
  it("also checks requirement terms that are not keywords", () => {
    const gen = clone();
    gen.keywords = gen.keywords.filter(({ term }) => term !== "GraphQL");
    const graphql = at(gen.requirements, 3);
    graphql.status = "met";
    graphql.evidenceIds = ["k1"];
    at(at(gen.cv.experience, 0).bullets, 0).text = "Built GraphQL APIs";
    expectViolation(gen, "jd_term_not_in_profile", "experience.e1.0");
  });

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

  it("does not take a start or end month as a sourced number", () => {
    const profile = structuredClone(jane);
    at(profile.experience, 0).start = "2021-10";
    const gen = clone();
    at(gen.cv.experience, 0).bullets.push({
      text: "Led a team of 10",
      sourceIds: ["e1"],
    });
    expect(checkTraceability(profile, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_number", path: "experience.e1.3" },
    ]);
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

describe("labels", () => {
  it("flags a missing requirement's term in a heading", () => {
    const gen = clone();
    gen.labels.skills = "Skills (incl. GraphQL)";
    expectViolation(gen, "missing_term_in_cv", "labels.skills");
  });

  it("flags a job term the profile lacks in a heading", () => {
    const gen = clone();
    gen.keywords.push({ term: "Storybook", importance: "preferred" });
    gen.labels.projects = "Storybook projects";
    expectViolation(gen, "jd_term_not_in_profile", "labels.projects");
  });

  it("accepts month labels written with their month number", () => {
    const gen = clone();
    gen.labels.months = gen.labels.months.map((_, index) => `${index + 1}月`);
    expect(checkTraceability(jane, gen)).toEqual([]);
    gen.labels.months = gen.labels.months.map(
      (_, index) => `${String(index + 1).padStart(2, "0")}`,
    );
    expect(checkTraceability(jane, gen)).toEqual([]);
  });

  it("flags any other number in a month label", () => {
    const gen = clone();
    gen.labels.months[0] = "Jan 2020";
    expect(checkTraceability(jane, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_number", path: "labels.months.0" },
    ]);
  });

  it("flags any number in a label", () => {
    const gen = clone();
    gen.labels.experience = "Experience (5 years)";
    gen.labels.months[11] = "Dec 2";
    expect(checkTraceability(jane, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_number", path: "labels.experience" },
      { code: "unsourced_number", path: "labels.months.11" },
    ]);
  });
});

describe("rule 5: numbers written as words", () => {
  function nurseWith(text: string, sourceIds = ["s1"]): Generation {
    const gen = structuredClone(nurseEn);
    gen.cv.summary = { text, sourceIds };
    return gen;
  }

  it("flags a spelled-out number that the cited sources lack", () => {
    // The nurse's summary says 5 years, not 3.
    expect(
      checkTraceability(
        nurse,
        nurseWith("Registered nurse with three years of experience."),
      ).map(codeAndPath),
    ).toEqual([{ code: "unsourced_number", path: "summary" }]);
  });

  it("matches a spelled-out number with its digits, both ways", () => {
    expect(
      checkTraceability(
        nurse,
        nurseWith("Registered nurse with five years of experience."),
      ),
    ).toEqual([]);
    const profile = structuredClone(nurse);
    at(at(profile.experience, 0).bullets, 0).text =
      "Cared for twelve patients per shift";
    const gen = structuredClone(nurseEn);
    at(at(gen.cv.experience, 0).bullets, 0).text =
      "Provided patient care to 12 patients per shift";
    expect(checkTraceability(profile, gen)).toEqual([]);
  });

  it("reads number words in the CV's language only", () => {
    const profile = structuredClone(jane);
    profile.summary.text = "Vendedora com 3 anos de experiência.";
    const gen = clone();
    gen.job.language = "pt-BR";
    gen.cv.summary = {
      text: "Vendedora com três anos de experiência, dos quais um em loja.",
      sourceIds: ["s1"],
    };
    // "três" is 3, which the source has; "dos" is Portuguese for "of the".
    expect(checkTraceability(profile, gen)).toEqual([]);
    gen.job.language = "es";
    gen.cv.summary.text =
      "Vendedora con tres años de experiencia, dos en tienda.";
    expect(checkTraceability(profile, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_number", path: "summary" },
    ]);
  });

  it("does not take a hyphenated compound for a count", () => {
    expect(
      checkTraceability(
        nurse,
        nurseWith(
          "Registered nurse with 5 years of experience in two-person teams.",
        ),
      ),
    ).toEqual([]);
    expect(
      checkTraceability(
        nurse,
        nurseWith("Registered nurse with twenty-five years of experience."),
      ).map(codeAndPath),
    ).toEqual([{ code: "unsourced_number", path: "summary" }]);
  });

  it("reads a source's number words in every language, ambiguous ones too", () => {
    const profile = structuredClone(nurse);
    profile.summary.text =
      "Enfermera con dos años en urgencias y once años en planta.";
    const gen = structuredClone(nurseEn);
    gen.job.language = "es";
    gen.cv.summary = {
      text: "Enfermera con dos años en urgencias y once años en planta.",
      sourceIds: ["s1"],
    };
    expect(checkTraceability(profile, gen)).toEqual([]);
    gen.cv.summary.text = "Enfermera con tres años en urgencias.";
    expect(checkTraceability(profile, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_number", path: "summary" },
    ]);
  });

  it("reads labels for digits only, so a month name is not a number", () => {
    const gen = structuredClone(GenerationSchema.parse(backendPtJson));
    expect(gen.labels.months[11]).toBe("dez.");
    gen.labels.months[9] = "Dez";
    expect(checkTraceability(jane, gen)).toEqual([]);
  });
});

describe("names are sourced", () => {
  function nurseBullet(text: string): Generation {
    const gen = structuredClone(nurseEn);
    at(at(gen.cv.experience, 0).bullets, 0).text = text;
    return gen;
  }

  it("flags an employer the profile never names", () => {
    const violations = checkTraceability(
      nurse,
      nurseBullet("Cared for 6 patients per shift at Lakemont Clinic"),
    );
    // "Clinic" is in the profile (Sample City Clinic); "Lakemont" is not.
    expect(violations).toEqual([
      {
        code: "unsourced_name",
        path: "experience.e1.0",
        detail: 'name "Lakemont" is not in the profile',
      },
    ]);
  });

  it("flags a certification the profile never names", () => {
    const gen = structuredClone(nurseEn);
    gen.cv.summary.text =
      "Registered nurse with 5 years of experience, holding BLS and ACLS certification.";
    expect(checkTraceability(nurse, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_name", path: "summary" },
    ]);
  });

  it("flags a tool the profile never names, wherever the sentence puts it", () => {
    const gen = clone();
    const bullet = at(at(gen.cv.experience, 0).bullets, 0);
    bullet.text = `${bullet.text} on Kubernetes`;
    expectViolation(gen, "unsourced_name", "experience.e1.0");
    bullet.text = "Deployed React apps to k8s";
    expectViolation(gen, "unsourced_name", "experience.e1.0");
    bullet.text = "Stored files in S3";
    expectViolation(gen, "unsourced_name", "experience.e1.0");
  });

  it("flags a client or place in a sales CV", () => {
    const profile = structuredClone(nurse);
    at(at(profile.experience, 0).bullets, 0).text =
      "Opened 6 new accounts in the region";
    const gen = nurseBullet("Opened 6 new accounts for McKinsey in Lisbon");
    expect(checkTraceability(profile, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_name", path: "experience.e1.0" },
      { code: "unsourced_name", path: "experience.e1.0" },
    ]);
  });

  it("accepts names that any text of the profile has, cited or not", () => {
    const profile = structuredClone(nurse);
    profile.skills.push({ id: "k6", name: "ACLS certification" });
    at(profile.experience, 1).company = "Lakemont Clinic";
    const gen = structuredClone(nurseEn);
    gen.cv.summary.text =
      "Registered nurse with 5 years of experience, holding BLS and ACLS certification.";
    at(at(gen.cv.experience, 0).bullets, 0).text =
      "Cared for 6 patients per shift, as before at Lakemont Clinic";
    expect(checkTraceability(profile, gen)).toEqual([]);
  });

  it("reports each name once per text", () => {
    const gen = nurseBullet(
      "Cared for 6 patients at Lakemont, Lakemont's busiest unit",
    );
    expect(checkTraceability(nurse, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_name", path: "experience.e1.0" },
    ]);
  });

  it("does not flag the capital that starts a sentence or list item", () => {
    const gen = structuredClone(nurseEn);
    gen.cv.headline.text = "Registered Nurse · Patient care: Triage";
    gen.cv.summary.text =
      "Registered nurse with 5 years of experience. Calm under pressure.";
    expect(checkTraceability(nurse, gen)).toEqual([]);
  });

  it("accepts the CV's own labels, language names and weekdays", () => {
    const gen = structuredClone(nurseEn);
    gen.labels.present = "Today";
    at(at(gen.cv.experience, 0).bullets, 0).text =
      "Cared for 6 patients per shift until Today, Monday to Friday, in English and Spanish";
    expect(checkTraceability(nurse, gen)).toEqual([]);
  });

  it("leaves a job term to the job term rules, with no second violation", () => {
    const gen = nurseBullet("Cared for 6 patients per shift in the ICU");
    expect(checkTraceability(nurse, gen).map(codeAndPath)).toEqual([
      { code: "missing_term_in_cv", path: "experience.e1.0" },
      { code: "jd_term_not_in_profile", path: "experience.e1.0" },
    ]);
  });

  it("still checks a name that is only part of a job term", () => {
    const gen = structuredClone(nurseEn);
    gen.keywords.push({ term: "PALS certification", importance: "preferred" });
    at(at(gen.cv.experience, 0).bullets, 0).text =
      "Cared for 6 patients per shift, PALS trained";
    expect(checkTraceability(nurse, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_name", path: "experience.e1.0" },
    ]);
  });

  it("does not take German nouns for names, but still checks acronyms", () => {
    const gen = structuredClone(nurseEn);
    gen.job.language = "de";
    const bullet = at(at(gen.cv.experience, 0).bullets, 0);
    bullet.text =
      "Betreute 6 Patienten pro Schicht auf einer Station mit 32 Betten";
    expect(checkTraceability(nurse, gen)).toEqual([]);
    bullet.text = "Betreute 6 Patienten pro Schicht mit ACLS-Zertifikat";
    expect(checkTraceability(nurse, gen).map(codeAndPath)).toEqual([
      { code: "unsourced_name", path: "experience.e1.0" },
    ]);
  });

  it("does not check skills, which rule 2 covers", () => {
    const gen = structuredClone(nurseEn);
    gen.cv.skills.push("ACLS");
    expect(checkTraceability(nurse, gen).map(codeAndPath)).toEqual([
      { code: "skill_not_in_profile", path: "skills.5" },
    ]);
  });

  it.each([
    ["frontend-en", frontendEnJson, jane],
    ["backend-pt", backendPtJson, jane],
    ["no-company", noCompanyJson, jane],
    ["nurse-en", nurseEnJson, nurse],
  ] as const)(
    "finds names in %s and passes them all",
    (_name, json, profile) => {
      const gen = GenerationSchema.parse(json);
      const names = cvTexts(gen).flatMap(({ text }) =>
        extractNames(text, gen.job.language),
      );
      expect(names.length).toBeGreaterThan(0);
      expect(checkTraceability(profile, gen)).toEqual([]);
    },
  );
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

// The profile texts that `id` covers, or undefined when the profile has no such id.
const sourceTexts = (profile: ProfileContent, id: string) =>
  indexSources(profile).get(id)?.texts;

describe("indexSources", () => {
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

  it("skips an end date the CV does not state", () => {
    const profile = structuredClone(jane);
    at(profile.experience, 1).end = "";
    expect(sourceTexts(profile, "e2")).toEqual([
      "IT Intern",
      "Sample Labs",
      "2022-01",
    ]);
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
