import { describe, expect, it } from "vitest";

import { GenerationSchema } from "@/core/schemas/ai";
import { ProfileContentSchema } from "@/core/schemas/profile";
import {
  AtsResultSchema,
  SavedCvSnapshotSchema,
  type AtsResult,
} from "@/core/schemas/snapshot";

import janeJson from "../../../tests/fixtures/jane-example.profile.json";
import backendPt from "../../../tests/fixtures/generations/backend-pt.json";

const ats = (): AtsResult => ({
  total: 64,
  label: "needs_work",
  keywords: { score: 62.5, matched: 4, total: 5, missing: ["Docker"] },
  sections: { score: 80, missing: ["education"] },
  format: { score: 80, failed: ["wordCount"] },
});

const snapshot = () => ({
  profile: ProfileContentSchema.parse(janeJson),
  profileName: "Backend",
  generation: GenerationSchema.parse(backendPt),
  ats: ats(),
  rewritten: ["cv.headline", "cv.summary"],
  requirementsSummary: { met: 3, partial: 0, missing: 1 },
});

describe("SavedCvSnapshotSchema", () => {
  it("parses a snapshot built from the fixtures", () => {
    expect(SavedCvSnapshotSchema.safeParse(snapshot()).success).toBe(true);
  });

  it("rejects a snapshot whose profile is not a stored profile", () => {
    const bad = snapshot();
    (bad.profile.summary as { id: string }).id = "s2";
    expect(SavedCvSnapshotSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects negative requirement counts", () => {
    const bad = snapshot();
    bad.requirementsSummary.missing = -1;
    expect(SavedCvSnapshotSchema.safeParse(bad).success).toBe(false);
  });
});

describe("AtsResultSchema", () => {
  it("parses a breakdown", () => {
    expect(AtsResultSchema.safeParse(ats()).success).toBe(true);
  });

  it.each([
    ["an unknown label", { label: "excellent" }],
    ["a total above 100", { total: 101 }],
    ["a fractional total", { total: 85.5 }],
    ["an unknown section", { sections: { score: 80, missing: ["photo"] } }],
    ["an unknown format rule", { format: { score: 80, failed: ["fonts"] } }],
  ])("rejects %s", (_, change) => {
    expect(AtsResultSchema.safeParse({ ...ats(), ...change }).success).toBe(
      false,
    );
  });
});
