import { describe, expect, it } from "vitest";

import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";
import { detectRewritten } from "@/core/rewritten";
import { cvTexts } from "@/core/traceability";

import janeJson from "../../tests/fixtures/jane-example.profile.json";
import sparseJson from "../../tests/fixtures/sparse.profile.json";
import backendPtJson from "../../tests/fixtures/generations/backend-pt.json";
import frontendEnJson from "../../tests/fixtures/generations/frontend-en.json";
import nurseEnJson from "../../tests/fixtures/generations/nurse-en.json";
import nurseJson from "../../tests/fixtures/nurse.profile.json";
import {
  buildCvDocument,
  cvPlainText,
  formatCvDate,
  type CvDocument,
  type CvLine,
} from "./cv-document";

const jane: ProfileContent = ProfileContentSchema.parse(janeJson);
const sparse: ProfileContent = ProfileContentSchema.parse(sparseJson);
const nurse: ProfileContent = ProfileContentSchema.parse(nurseJson);
const frontendEn: Generation = GenerationSchema.parse(frontendEnJson);
const backendPt: Generation = GenerationSchema.parse(backendPtJson);
const nurseEn: Generation = GenerationSchema.parse(nurseEnJson);

function at<T>(items: T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`No item at ${index}`);
  return item;
}

type Section = CvDocument["sections"][number];

function section<K extends Section["kind"]>(
  doc: CvDocument,
  kind: K,
): Extract<Section, { kind: K }> {
  const found = doc.sections.find(
    (item): item is Extract<Section, { kind: K }> => item.kind === kind,
  );
  if (found === undefined) throw new Error(`No ${kind} section`);
  return found;
}

const kinds = (doc: CvDocument) => doc.sections.map(({ kind }) => kind);

function lines(doc: CvDocument): CvLine[] {
  return [
    doc.headline,
    ...doc.sections.flatMap((item) => {
      if (item.kind === "summary") return [item.line];
      if (item.kind === "experience") {
        return item.entries.flatMap(({ bullets }) => bullets);
      }
      if (item.kind === "projects") {
        return item.entries.map(({ description }) => description);
      }
      return [];
    }),
  ];
}

describe("formatCvDate", () => {
  it("writes the month label and the year", () => {
    expect(formatCvDate("2023-03", frontendEn.labels)).toBe("Mar 2023");
    expect(formatCvDate("2022-12", backendPt.labels)).toBe("dez. 2022");
  });

  it("falls back to English when the month label is blank", () => {
    const months = frontendEn.labels.months.map(() => " ");
    expect(formatCvDate("2023-03", { ...backendPt.labels, months })).toBe(
      "Mar 2023",
    );
  });
});

describe("buildCvDocument", () => {
  const doc = buildCvDocument(jane, frontendEn, []);

  it("takes the header from the profile", () => {
    expect(doc.language).toBe("en");
    expect(doc.name).toBe("Jane Example");
    expect(doc.headline.text).toBe(frontendEn.cv.headline.text);
    expect(doc.contact).toEqual([
      "jane@example.com",
      "+1 555 0100",
      "github.com/jane-example",
    ]);
    expect(doc.labels).toEqual(frontendEn.labels);
  });

  it("says whether there is an email or a phone", () => {
    const has = (email: string, phone: string) => {
      const profile = structuredClone(jane);
      Object.assign(profile.contact, { email, phone });
      return buildCvDocument(profile, frontendEn, []).hasEmailOrPhone;
    };
    expect(has("jane@example.com", "")).toBe(true);
    expect(has("", "+1 555 0100")).toBe(true);
    expect(has("", "  ")).toBe(false);
  });

  it("says whether each experience entry has a start date", () => {
    const profile = structuredClone(jane);
    at(profile.experience, 1).start = null;
    const { entries } = section(
      buildCvDocument(profile, frontendEn, []),
      "experience",
    );
    expect(entries.map(({ hasStart }) => hasStart)).toEqual([true, false]);
  });

  it("orders the sections", () => {
    expect(kinds(doc)).toEqual([
      "summary",
      "experience",
      "projects",
      "skills",
      "education",
    ]);
  });

  it("renders experience facts from the profile", () => {
    const [first, second] = section(doc, "experience").entries;
    expect(first?.title).toBe("Software Developer · Example Corp");
    expect(first?.dates).toBe("Mar 2023 – Present");
    expect(first?.bullets).toHaveLength(3);
    expect(second?.title).toBe("IT Intern · Sample Labs");
    expect(second?.dates).toBe("Jan 2022 – Feb 2023");
  });

  it("renders projects, skills and education", () => {
    expect(at(section(doc, "projects").entries, 0).title).toBe(
      "LMS platform · NestJS, React, PostgreSQL",
    );
    expect(section(doc, "skills").text).toBe(
      "React, TypeScript, Next.js, Jest, Node.js, Git",
    );
    expect(section(doc, "education").entries).toEqual([
      "B.Sc. Computer Science · Example University · 2018 – 2022",
    ]);
  });

  it("writes each skill as the profile spells it", () => {
    const gen = structuredClone(frontendEn);
    gen.cv.skills = ["TS", "react", "node.js\n", "next.js", "Unlisted"];
    expect(section(buildCvDocument(jane, gen, []), "skills").text).toBe(
      "TypeScript, React, Node.js, Next.js, Unlisted",
    );
  });

  it("writes a nurse's skills as the profile spells them", () => {
    const gen = structuredClone(nurseEn);
    gen.cv.skills = ["patient  care", "IV\ntherapy"];
    expect(section(buildCvDocument(nurse, gen, []), "skills").text).toBe(
      "Patient care, IV therapy",
    );
  });

  it("uses the generation's date words", () => {
    const pt = buildCvDocument(jane, backendPt, []);
    expect(pt.language).toBe("pt-BR");
    expect(section(pt, "experience").entries.map(({ dates }) => dates)).toEqual(
      ["mar. 2023 – Atual", "jan. 2022 – fev. 2023"],
    );
  });

  it("falls back to English for blank labels", () => {
    const gen = structuredClone(backendPt);
    gen.labels.present = "";
    gen.labels.skills = "  ";
    const result = buildCvDocument(jane, gen, []);
    expect(result.labels.present).toBe("Present");
    expect(result.labels.skills).toBe("Skills");
    expect(result.labels.summary).toBe("Resumo");
    expect(at(section(result, "experience").entries, 0).dates).toBe(
      "mar. 2023 – Present",
    );
  });

  it.each([
    ["http://example.com/jane", "example.com/jane"],
    ["HTTPS://example.com/jane", "example.com/jane"],
    ["https://linkedin.com/in/jane", "linkedin.com/in/jane"],
  ])("strips the scheme of %s", (stored, shown) => {
    const profile = structuredClone(jane);
    profile.contact.links = { portfolio: stored };
    expect(buildCvDocument(profile, frontendEn, []).contact).toContain(shown);
  });

  it("leaves empty contact values out", () => {
    const profile = structuredClone(jane);
    profile.contact.phone = "";
    profile.contact.links = { linkedin: "", github: "" };
    expect(buildCvDocument(profile, frontendEn, []).contact).toEqual([
      "jane@example.com",
    ]);
  });

  it("shows only the end when the start is unknown", () => {
    const profile = structuredClone(jane);
    at(profile.experience, 0).start = null;
    at(profile.experience, 1).start = null;
    const entries = section(
      buildCvDocument(profile, frontendEn, []),
      "experience",
    ).entries;
    expect(entries.map(({ dates }) => dates)).toEqual(["Present", "Feb 2023"]);
  });

  it("shows only the start when the end is not stated", () => {
    const profile = structuredClone(jane);
    at(profile.experience, 1).end = "";
    const entries = section(
      buildCvDocument(profile, frontendEn, []),
      "experience",
    ).entries;
    expect(entries.map(({ dates }) => dates)).toEqual([
      "Mar 2023 – Present",
      "Jan 2022",
    ]);
  });

  it.each([
    [null, 2022, " · 2022"],
    [2018, null, " · 2018"],
    [null, null, ""],
  ])("shows education years %s to %s", (startYear, endYear, suffix) => {
    const profile = structuredClone(jane);
    Object.assign(at(profile.education, 0), { startYear, endYear });
    expect(
      section(buildCvDocument(profile, frontendEn, []), "education").entries,
    ).toEqual([`B.Sc. Computer Science · Example University${suffix}`]);
  });

  it("leaves no dangling separator when a fact is blank", () => {
    const profile = structuredClone(jane);
    at(profile.experience, 0).company = "";
    at(profile.projects, 0).technologies = [];
    at(profile.education, 0).institution = "";
    const result = buildCvDocument(profile, frontendEn, []);
    expect(at(section(result, "experience").entries, 0).title).toBe(
      "Software Developer",
    );
    expect(at(section(result, "projects").entries, 0).title).toBe(
      "LMS platform",
    );
    expect(section(result, "education").entries).toEqual([
      "B.Sc. Computer Science · 2018 – 2022",
    ]);
  });

  it("renders the role of the cited profile entry", () => {
    const gen = structuredClone(frontendEn);
    at(gen.cv.experience, 0).sourceId = "e2";
    const entry = at(
      section(buildCvDocument(jane, gen, []), "experience").entries,
      0,
    );
    expect(entry.title).toBe("IT Intern · Sample Labs");
    expect(entry.dates).toBe("Jan 2022 – Feb 2023");
    expect(at(entry.bullets, 0).path).toBe("experience.e2.0");
  });

  it("skips entries whose id is not in the profile", () => {
    const gen = structuredClone(frontendEn);
    at(gen.cv.experience, 0).sourceId = "e9";
    at(gen.cv.projects, 0).sourceId = "p9";
    at(gen.cv.education, 0).sourceId = "d9";
    const result = buildCvDocument(jane, gen, []);
    expect(kinds(result)).toEqual(["summary", "experience", "skills"]);
    expect(section(result, "experience").entries).toHaveLength(1);
  });

  it("omits the sections a sparse profile cannot fill", () => {
    const gen = structuredClone(frontendEn);
    gen.cv.experience = gen.cv.experience.slice(0, 1);
    gen.cv.projects = [];
    gen.cv.education = [];
    expect(kinds(buildCvDocument(sparse, gen, []))).toEqual([
      "summary",
      "experience",
      "skills",
    ]);
  });

  it("omits the summary and skills sections when they are empty", () => {
    const gen = structuredClone(frontendEn);
    gen.cv.summary = { text: "", sourceIds: [] };
    gen.cv.skills = [];
    expect(kinds(buildCvDocument(jane, gen, []))).toEqual([
      "experience",
      "projects",
      "education",
    ]);
  });

  it("drops blank bullets and keeps the other paths", () => {
    const gen = structuredClone(frontendEn);
    at(at(gen.cv.experience, 0).bullets, 1).text = "  ";
    const entry = at(
      section(buildCvDocument(jane, gen, []), "experience").entries,
      0,
    );
    expect(entry.bullets.map(({ path }) => path)).toEqual([
      "experience.e1.0",
      "experience.e1.2",
    ]);
  });

  it("keeps each written line on one line", () => {
    const gen = structuredClone(frontendEn);
    gen.cv.headline.text = " Frontend\r\nDeveloper ";
    at(at(gen.cv.experience, 0).bullets, 0).text = "Cared for\n\n  patients\t";
    const result = buildCvDocument(jane, gen, []);
    expect(result.headline.text).toBe("Frontend Developer");
    expect(
      at(at(section(result, "experience").entries, 0).bullets, 0).text,
    ).toBe("Cared for patients");
  });

  it("drops a project with a blank description", () => {
    const gen = structuredClone(frontendEn);
    at(gen.cv.projects, 0).description.text = " ";
    expect(kinds(buildCvDocument(jane, gen, []))).not.toContain("projects");
  });

  it("drops an experience entry with no title and no bullets", () => {
    const profile = structuredClone(jane);
    Object.assign(at(profile.experience, 1), { role: "", company: " " });
    const gen = structuredClone(frontendEn);
    at(at(gen.cv.experience, 1).bullets, 0).text = "";
    const { entries } = section(
      buildCvDocument(profile, gen, []),
      "experience",
    );
    expect(entries.map(({ title }) => title)).toEqual([
      "Software Developer · Example Corp",
    ]);
  });

  it("keeps an experience entry that has a title or a bullet", () => {
    const profile = structuredClone(jane);
    Object.assign(at(profile.experience, 1), { role: "", company: "" });
    const gen = structuredClone(frontendEn);
    at(gen.cv.experience, 0).bullets = [];
    const { entries } = section(
      buildCvDocument(profile, gen, []),
      "experience",
    );
    expect(entries.map(({ bullets }) => bullets.length)).toEqual([0, 1]);
  });

  it("drops blank education entries and then the empty section", () => {
    const profile = structuredClone(jane);
    Object.assign(at(profile.education, 0), {
      degree: "",
      institution: " ",
      startYear: null,
      endYear: null,
    });
    expect(kinds(buildCvDocument(profile, frontendEn, []))).not.toContain(
      "education",
    );
  });

  it("omits the experience section when no entry is left", () => {
    const profile = structuredClone(jane);
    for (const item of profile.experience) {
      Object.assign(item, { role: "", company: "" });
    }
    const gen = structuredClone(frontendEn);
    for (const item of gen.cv.experience) item.bullets = [];
    expect(kinds(buildCvDocument(profile, gen, []))).not.toContain(
      "experience",
    );
  });

  it("builds a non-tech CV from the nurse profile", () => {
    const result = buildCvDocument(nurse, nurseEn, []);
    expect(kinds(result)).toEqual([
      "summary",
      "experience",
      "skills",
      "education",
    ]);
    expect(
      section(result, "experience").entries.map(({ title }) => title),
    ).toEqual([
      "Registered Nurse · Example General Hospital",
      "Emergency Room Nurse · Sample City Clinic",
    ]);
  });

  it("gives every line the path of its generated text", () => {
    const expected = cvTexts(frontendEn)
      .filter(({ path }) => !path.startsWith("skills."))
      .map(({ path, text }) => ({ path, text }));
    expect(lines(doc).map(({ path, text }) => ({ path, text }))).toEqual(
      expected,
    );
  });

  it("copies the rewritten flags onto the lines", () => {
    const rewritten = detectRewritten(jane, frontendEn);
    const result = buildCvDocument(jane, frontendEn, rewritten);
    const flagged = lines(result).filter((line) => line.rewritten);
    expect(flagged.map(({ path }) => path)).toEqual(rewritten);
    expect(flagged.length).toBeGreaterThan(0);
    expect(flagged.length).toBeLessThan(lines(result).length);
  });
});

describe("cvPlainText", () => {
  it("contains everything the CV shows", () => {
    const doc = buildCvDocument(jane, backendPt, []);
    const text = cvPlainText(doc);
    const experience = section(doc, "experience").entries;
    const projects = section(doc, "projects").entries;
    for (const expected of [
      doc.name,
      ...doc.contact,
      ...lines(doc).map((line) => line.text),
      ...experience.flatMap(({ title, dates }) => [title, dates]),
      ...projects.map(({ title }) => title),
      section(doc, "skills").text,
      ...section(doc, "education").entries,
      "Resumo",
      "Experiência",
      "Projetos",
      "Competências",
      "Formação",
    ]) {
      expect(text).toContain(expected);
    }
  });

  it("has no heading for an omitted section and no blank lines", () => {
    const gen = structuredClone(frontendEn);
    gen.cv.projects = [];
    gen.cv.education = [];
    const text = cvPlainText(buildCvDocument(sparse, gen, []));
    expect(text).not.toContain("Projects");
    expect(text).not.toContain("Education");
    expect(text.split("\n").every((line) => line.trim() !== "")).toBe(true);
  });
});
