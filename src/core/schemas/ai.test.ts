import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { describe, expect, it } from "vitest";

import {
  draftToInput,
  GenerationSchema,
  ProfileDraftSchema,
  type Generation,
  type ProfileDraft,
} from "@/core/schemas/ai";
import {
  ensureIds,
  ProfileContentSchema,
  ProfileDraftContentSchema,
} from "@/core/schemas/profile";

import janeJson from "../../../tests/fixtures/jane-example.profile.json";
import extractionJson from "../../../tests/fixtures/extractions/jane-example.json";
import backendPt from "../../../tests/fixtures/generations/backend-pt.json";
import frontendEn from "../../../tests/fixtures/generations/frontend-en.json";
import noCompany from "../../../tests/fixtures/generations/no-company.json";
import nurseEn from "../../../tests/fixtures/generations/nurse-en.json";
import nurseJson from "../../../tests/fixtures/nurse.profile.json";

const generations = {
  "frontend-en": frontendEn,
  "backend-pt": backendPt,
  "no-company": noCompany,
  "nurse-en": nurseEn,
};

const generation = (): Generation =>
  GenerationSchema.parse(structuredClone(frontendEn));

describe("GenerationSchema", () => {
  it.each(Object.entries(generations))("parses the %s fixture", (_, json) => {
    expect(GenerationSchema.safeParse(json).success).toBe(true);
  });

  it("parses the nurse profile fixture", () => {
    expect(ProfileContentSchema.safeParse(nurseJson).success).toBe(true);
  });

  it("caps every label at 40 characters", () => {
    const long = "x".repeat(41);
    const ok = generation();
    ok.labels.skills = "x".repeat(40);
    ok.labels.months[0] = "x".repeat(40);
    expect(GenerationSchema.safeParse(ok).success).toBe(true);
    for (const key of [
      "summary",
      "experience",
      "projects",
      "skills",
      "education",
      "present",
    ] as const) {
      const gen = generation();
      gen.labels[key] = long;
      expect(GenerationSchema.safeParse(gen).success).toBe(false);
    }
    const gen = generation();
    gen.labels.months[5] = long;
    expect(GenerationSchema.safeParse(gen).success).toBe(false);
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

  it("keeps the key order", () => {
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

  it("accepts null start dates and out-of-range years", () => {
    const withNulls = structuredClone(extractionJson) as unknown as {
      experience: { start: string | null }[];
      education: { startYear: number | null; endYear: number | null }[];
    };
    withNulls.experience[0]!.start = null;
    withNulls.education[0]!.startYear = null;
    expect(ProfileDraftSchema.safeParse(withNulls).success).toBe(true);
    // The API does not enforce numeric bounds, so a typo such as 2201 must
    // not make the whole extraction invalid; draftToInput drops it.
    withNulls.education[0]!.startYear = 1899;
    withNulls.education[0]!.endYear = 2201;
    expect(ProfileDraftSchema.safeParse(withNulls).success).toBe(true);
  });

  it("keeps the key order", () => {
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

  it("asks whether each job is current, right after its end date", () => {
    expect(
      Object.keys(ProfileDraftSchema.shape.experience.element.shape),
    ).toEqual(["role", "company", "start", "end", "current", "bullets"]);
  });

  it("describes the year format to Claude", () => {
    const { schema } = zodOutputFormat(ProfileDraftSchema);
    const education = (
      schema as {
        properties: {
          education: {
            items: { properties: Record<string, { description?: string }> };
          };
        };
      }
    ).properties.education.items.properties;
    expect(education.startYear?.description).toBe("4-digit year or null");
    expect(education.endYear?.description).toBe("4-digit year or null");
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

  it("turns a year outside 1900–2100 into null", () => {
    const input = ProfileDraftSchema.parse({
      ...structuredClone(extractionJson),
      education: [
        { degree: "A", institution: "B", startYear: 2201, endYear: 1899 },
        { degree: "C", institution: "D", startYear: 1900, endYear: 2100 },
      ],
    });
    const { education } = draftToInput(input).content;
    expect(education[0]).toMatchObject({ startYear: null, endYear: null });
    expect(education[1]).toMatchObject({ startYear: 1900, endYear: 2100 });
  });

  const job = (change: Partial<ProfileDraft["experience"][number]>) => {
    const input = draft();
    Object.assign(input.experience[0]!, change);
    return draftToInput(input).content.experience[0]!;
  };

  it("marks a job ongoing only when the CV says it is current", () => {
    expect(job({ end: "", current: true }).end).toBeNull();
    expect(job({ end: "2024-05", current: true }).end).toBeNull();
    expect(job({ end: "2024-05", current: false }).end).toBe("2024-05");
  });

  it("leaves an unknown end empty for the owner to fill in", () => {
    expect(job({ end: "", current: false }).end).toBe("");
    expect(job({ end: "Feb 2023", current: false }).end).toBe("");
  });

  it("turns a start date that is not YYYY-MM into null", () => {
    expect(job({ start: "Mar 2023" }).start).toBeNull();
    expect(job({ start: "2023-13" }).start).toBeNull();
    expect(job({ start: "2023-03" }).start).toBe("2023-03");
  });

  it("keeps an imported draft with gaps editable instead of rejecting it", () => {
    const input = draft();
    input.contact.email = "";
    input.summary = "x".repeat(1300);
    input.experience[1]!.end = "";
    const content = ensureIds(draftToInput(input).content);
    expect(ProfileDraftContentSchema.safeParse(content).success).toBe(true);
    expect(ProfileContentSchema.safeParse(content).success).toBe(false);
  });

  it("drops empty links", () => {
    const input = draft();
    input.contact.links.github = "";
    expect(draftToInput(input).content.contact.links).toStrictEqual({});
  });
});
