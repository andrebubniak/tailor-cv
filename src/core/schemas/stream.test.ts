import { describe, expect, it } from "vitest";

import { GenerationSchema } from "@/core/schemas/ai";
import { ProfileContentSchema } from "@/core/schemas/profile";
import {
  AnalyzeEventSchema,
  GenerateEventSchema,
  GenerateResultSchema,
} from "@/core/schemas/stream";

import janeJson from "../../../tests/fixtures/jane-example.profile.json";
import frontendEn from "../../../tests/fixtures/generations/frontend-en.json";

const generation = GenerationSchema.parse(frontendEn);

const ats = {
  total: 86,
  label: "strong",
  keywords: { score: 80, matched: 4, total: 8, missing: ["App Router"] },
  sections: { score: 100, missing: [] },
  format: { score: 100, failed: [] },
};

const generateResult = {
  profileId: "3f1c2b7e-8a4d-4c5e-9f6a-1b2c3d4e5f60",
  profileName: "Frontend",
  jobDescription: "Frontend Developer at Acme Labs. ".repeat(3),
  generation,
  ats,
  rewritten: ["cv.headline", "cv.experience.0.bullets.0"],
  requirementsSummary: { met: 1, partial: 2, missing: 2 },
};

const progress = {
  type: "progress",
  step: 2,
  total: 5,
  id: "experience",
  values: { count: 2 },
};

describe("AnalyzeEventSchema", () => {
  it.each([
    ["progress", progress],
    [
      "progress without values",
      { type: "progress", step: 1, total: 5, id: "contact" },
    ],
    [
      "result",
      {
        type: "result",
        tagline: "React + TypeScript",
        content: ProfileContentSchema.parse(janeJson),
        pendingFileKey: "3f1c2b7e-8a4d-4c5e-9f6a-1b2c3d4e5f60.pdf",
        sourceFileName: "Jane Example CV.pdf",
      },
    ],
    ["error", { type: "error", code: "invalid_file_type" }],
  ])("parses a %s event", (_, event) => {
    expect(AnalyzeEventSchema.safeParse(event).success).toBe(true);
  });

  it("accepts a result with gaps the review form will flag", () => {
    const content = ProfileContentSchema.parse(janeJson);
    content.contact.email = "";
    content.experience[1]!.end = "";
    expect(
      AnalyzeEventSchema.safeParse({
        type: "result",
        tagline: "",
        content,
        pendingFileKey: "3f1c2b7e-8a4d-4c5e-9f6a-1b2c3d4e5f60.docx",
        sourceFileName: "cv.docx",
      }).success,
    ).toBe(true);
  });

  it("rejects an unknown event type", () => {
    expect(AnalyzeEventSchema.safeParse({ type: "done" }).success).toBe(false);
  });

  it("rejects an unknown progress id", () => {
    expect(
      AnalyzeEventSchema.safeParse({ ...progress, id: "uploading" }).success,
    ).toBe(false);
  });

  it("rejects an unknown error code", () => {
    expect(
      AnalyzeEventSchema.safeParse({ type: "error", code: "boom" }).success,
    ).toBe(false);
  });

  it("rejects a pending file key that could leave the pending folder", () => {
    expect(
      AnalyzeEventSchema.safeParse({
        type: "result",
        tagline: "",
        content: ProfileContentSchema.parse(janeJson),
        pendingFileKey: "../secret.pdf",
        sourceFileName: "cv.pdf",
      }).success,
    ).toBe(false);
  });
});

describe("GenerateEventSchema", () => {
  it.each([
    ["progress", { ...progress, id: "requirements", values: { count: 5 } }],
    ["job", { type: "job", job: generation.job }],
    ["result", { type: "result", result: generateResult }],
    ["error", { type: "error", code: "rate_limited" }],
    [
      "error with violations",
      {
        type: "error",
        code: "check_failed",
        violations: ["missing_term_in_cv: GraphQL"],
      },
    ],
  ])("parses a %s event", (_, event) => {
    expect(GenerateEventSchema.safeParse(event).success).toBe(true);
  });

  it("rejects an unknown event type", () => {
    expect(
      GenerateEventSchema.safeParse({ type: "section", key: "cv" }).success,
    ).toBe(false);
  });

  it("rejects a result with an unknown ATS label", () => {
    expect(
      GenerateEventSchema.safeParse({
        type: "result",
        result: { ...generateResult, ats: { ...ats, label: "excellent" } },
      }).success,
    ).toBe(false);
  });

  it("parses a GenerateResult on its own", () => {
    expect(GenerateResultSchema.safeParse(generateResult).success).toBe(true);
  });
});
