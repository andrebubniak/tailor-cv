import { describe, expect, it } from "vitest";

import { VIOLATION_CODES } from "@/core/traceability";

import {
  EXTRACTION_REQUEST,
  EXTRACTION_SYSTEM,
  GENERATION_SYSTEM,
  generationRequest,
  retryRequest,
} from "./prompts";

describe("extraction prompt", () => {
  it.each([
    ["copy facts as written", /copy (every )?fact.* as (it is )?written/i],
    ["keep the CV's own language", /CV's own language/i],
    ["never improve, infer or invent", /never improve, infer or invent/i],
    ["unknown text → empty string", /unknown.*""/i],
    ["unknown lists → empty array", /\[\]/],
    ["dates as YYYY-MM", /YYYY-MM/],
    ["current only when the CV says so", /"current": true.*only when/i],
    ["no end date and not ongoing", /"current": false.*"end": ""/i],
    ["unknown start", /start.*unknown.*""|unknown start.*""/i],
    ["tagline length", /tagline.*60 characters/i],
    ["tagline names the role or area", /main role or area of expertise/i],
    ["keep proper names exactly", /proper names.*exactly as written/i],
    ["any profession", /any profession/i],
    ["roles in the CV's order", /in the order the CV lists them/i],
  ])("says: %s", (_rule, pattern) => {
    expect(EXTRACTION_SYSTEM).toMatch(pattern);
  });

  it("assumes no particular field", () => {
    for (const text of [EXTRACTION_SYSTEM, EXTRACTION_REQUEST]) {
      expect(text).not.toMatch(
        /\b(stack|developer|programming|software|framework|coding)\b/i,
      );
    }
  });
});

describe("generation prompt", () => {
  it.each([
    ["any profession", /any profession/i],
    ["only facts from the profile", /only facts from the profile/i],
    ["every text cites profile ids", /cites? .*profile ids/i],
    ["only existing ids", /only ids that exist in the profile/i],
    ["write in the job description's language", /job description's language/i],
    [
      "keep proper names exactly",
      /proper names \(tools, technologies, certifications, products, organisations\) exactly as written/i,
    ],
    ["company and location never guessed", /otherwise null[\s\S]*never guess/i],
    ["skills only from the profile", /exactly as the profile names it/i],
    [
      "missing terms stay out of cv and labels",
      /no term of a "missing" requirement may appear anywhere in "cv" or "labels"/i,
    ],
    [
      "missing requirements list a term",
      /"missing" requirement[\s\S]*at least one term/i,
    ],
    [
      "translation never brings in a job term",
      /a translated fact never uses a keyword or requirement term that the profile does not contain in that same wording[\s\S]*keep the profile.s own wording[\s\S]*or leave it out/i,
    ],
    [
      "job terms match within one profile text",
      /one single text of the profile \(a role, an employer, a bullet, a skill, a project name or description, a degree, an institution, the summary\)[\s\S]*never spans? two/i,
    ],
    [
      "job terms only when in the profile",
      /keyword or requirement term[\s\S]*only if[\s\S]*profile/i,
    ],
    [
      "names appear in the profile as written",
      /every name you write[\s\S]*\(an organisation, a certification, a tool, a product, a place\) must appear in the profile exactly as the profile writes it/i,
    ],
    [
      "translated titles in lower case",
      /in a translated CV, write translated job titles, departments and specialties in lower case[\s\S]*capitalise only names copied from the profile/i,
    ],
    [
      "never name the target company or its location",
      /never name the target company or its location/i,
    ],
    [
      "numbers written as the profile writes them",
      /write each number as the profile writes it/i,
    ],
    [
      "numbers come from the cited sources",
      /number[\s\S]*must appear in [\s\S]*sources/i,
    ],
    ["same job only", /never cite another experience entry/i],
    ["same project only", /only pN and pNd among project ids/i],
    [
      "evidence on met and partial",
      /"met" and "partial"[\s\S]*at least one id/i,
    ],
    ["no evidence on missing", /"missing" cites none/i],
    ["each entry once", /each at most once/i],
    ["labels at most 40 characters", /at most 40 characters/i],
    [
      "labels in the job description's language",
      /labels[\s\S]*job description's language/i,
    ],
    ["labels carry no facts", /labels never mention/i],
    ["month labels may hold their own number", /its own month number/i],
  ])("says: %s", (_rule, pattern) => {
    expect(GENERATION_SYSTEM).toMatch(pattern);
  });

  it.each(VIOLATION_CODES)("teaches the violation code %s", (code) => {
    expect(GENERATION_SYSTEM).toMatch(new RegExp(`^- ${code}: \\S`, "m"));
  });

  it("assumes no particular field", () => {
    expect(GENERATION_SYSTEM).not.toMatch(
      /\b(stack|developer|programming|software|framework|coding)\b/i,
    );
  });

  it("puts the profile and the job description in the request", () => {
    const request = generationRequest('{ "id": "s1" }', "Nurse wanted");
    expect(request).toContain('<profile>\n{ "id": "s1" }\n</profile>');
    expect(request).toContain(
      "<job_description>\nNurse wanted\n</job_description>",
    );
  });

  it("lists every violation in the retry request", () => {
    const request = retryRequest([
      { code: "unsourced_number", path: "summary", detail: '"45%" is new' },
      { code: "uncited_text", path: "headline", detail: "cites nothing" },
    ]);
    expect(request).toContain('- unsourced_number at summary: "45%" is new');
    expect(request).toContain("- uncited_text at headline: cites nothing");
  });
});
