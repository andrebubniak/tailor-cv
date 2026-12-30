import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { describe, expect, it } from "vitest";

import {
  draftToInput,
  GenerationSchema,
  ProfileDraftSchema,
  type Generation,
} from "@/core/schemas/ai";
import { ensureIds, ProfileContentSchema } from "@/core/schemas/profile";

import janeJson from "../../../tests/fixtures/jane-example.profile.json";
import extractionJson from "../../../tests/fixtures/extractions/jane-example.json";
import backendPt from "../../../tests/fixtures/generations/backend-pt.json";
import frontendEn from "../../../tests/fixtures/generations/frontend-en.json";
import noCompany from "../../../tests/fixtures/generations/no-company.json";

const generations = {
  "frontend-en": frontendEn,
  "backend-pt": backendPt,
  "no-company": noCompany,
};

const generation = (): Generation =>
  GenerationSchema.parse(structuredClone(frontendEn));

describe("GenerationSchema", () => {
  it.each(Object.entries(generations))("parses the %s fixture", (_, json) => {
    expect(GenerationSchema.safeParse(json).success).toBe(true);
  });

  it("keeps null company and location when the job states neither", () => {
    const { job } = GenerationSchema.parse(noCompany);
    expect(job.company).toBeNull();
    expect(job.location).toBeNull();
  });

  it("rejects an unknown requirement status", () => {
    const bad = generation() as unknown as {
      requirements: { status: string }[];
    };
    bad.requirements[0]!.status = "unknown";
    expect(GenerationSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects an unknown keyword importance", () => {
    const bad = generation() as unknown as {
      keywords: { importance: string }[];
    };
    bad.keywords[0]!.importance = "optional";
    expect(GenerationSchema.safeParse(bad).success).toBe(false);
  });

  it.each([11, 13])("rejects labels.months with %i entries", (count) => {
    const bad = generation();
    bad.labels.months = Array.from({ length: count }, (_, i) => `M${i}`);
    expect(GenerationSchema.safeParse(bad).success).toBe(false);
  });

  it("drops a role written into a CV entry (code renders it from the profile)", () => {
    const bad = generation() as unknown as {
      cv: { experience: Record<string, unknown>[] };
    };
    bad.cv.experience[0]!.role = "Senior Developer";
    expect(GenerationSchema.parse(bad).cv.experience[0]).not.toHaveProperty(
      "role",
    );
  });

  it("keeps the spec's key order", () => {
    expect(Object.keys(GenerationSchema.shape)).toEqual([
      "job",
      "keywords",
      "requirements",
      "cv",
      "labels",
    ]);
    expect(Object.keys(GenerationSchema.shape.cv.shape)).toEqual([
      "headline",
      "summary",
      "experience",
      "projects",
      "education",
      "skills",
    ]);
    expect(Object.keys(GenerationSchema.shape.labels.shape)).toEqual([
      "summary",
      "experience",
      "projects",
      "skills",
      "education",
      "present",
      "months",
    ]);
  });

  it("builds a Claude output format", () => {
    const format = zodOutputFormat(GenerationSchema);
    expect(format.type).toBe("json_schema");
    expect(format.parse(JSON.stringify(frontendEn))).toEqual(frontendEn);
  });
});

describe("ProfileDraftSchema", () => {
  it("parses the extraction fixture", () => {
    expect(ProfileDraftSchema.safeParse(extractionJson).success).toBe(true);
  });

  it("accepts null start dates and keeps the year bounds", () => {
    const withNulls = structuredClone(extractionJson) as unknown as {
      experience: { start: string | null }[];
      education: { startYear: number | null }[];
    };
    withNulls.experience[0]!.start = null;
    withNulls.education[0]!.startYear = null;
    expect(ProfileDraftSchema.safeParse(withNulls).success).toBe(true);
    withNulls.education[0]!.startYear = 1899;
    expect(ProfileDraftSchema.safeParse(withNulls).success).toBe(false);
  });

  it("keeps the spec's key order", () => {
    expect(Object.keys(ProfileDraftSchema.shape)).toEqual([
      "contact",
      "tagline",
      "summary",
      "experience",
      "projects",
      "education",
      "skills",
    ]);
  });

  it("builds a Claude output format", () => {
    const format = zodOutputFormat(ProfileDraftSchema);
    expect(format.type).toBe("json_schema");
    expect(format.parse(JSON.stringify(extractionJson))).toEqual(
      extractionJson,
    );
  });
});

describe("draftToInput", () => {
  const draft = () => ProfileDraftSchema.parse(structuredClone(extractionJson));

  it("maps the Jane Example draft to the stored profile once ids are assigned", () => {
    const { content } = draftToInput(draft());
    expect(ensureIds(content)).toStrictEqual(janeJson);
    expect(ProfileContentSchema.safeParse(ensureIds(content)).success).toBe(
      true,
    );
  });

  it("returns the suggested tagline separately", () => {
    expect(draftToInput(draft()).tagline).toBe("React + TypeScript");
  });

  it("carries missing start dates through as null", () => {
    const input = draft();
    input.experience[1]!.start = null;
    input.education[0]!.startYear = null;
    const content = ensureIds(draftToInput(input).content);
    expect(content.experience[1]!.start).toBeNull();
    expect(content.education[0]!.startYear).toBeNull();
    expect(ProfileContentSchema.safeParse(content).success).toBe(true);
  });

  it("drops empty links", () => {
    const input = draft();
    input.contact.links.github = "";
    expect(draftToInput(input).content.contact.links).toStrictEqual({});
  });
});
