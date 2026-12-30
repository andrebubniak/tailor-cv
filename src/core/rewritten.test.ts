import { describe, expect, it } from "vitest";

import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";

import janeJson from "../../tests/fixtures/jane-example.profile.json";
import backendPtJson from "../../tests/fixtures/generations/backend-pt.json";
import frontendEnJson from "../../tests/fixtures/generations/frontend-en.json";
import nurseEnJson from "../../tests/fixtures/generations/nurse-en.json";
import nurseJson from "../../tests/fixtures/nurse.profile.json";
import { detectRewritten } from "./rewritten";

const jane: ProfileContent = ProfileContentSchema.parse(janeJson);
const nurse: ProfileContent = ProfileContentSchema.parse(nurseJson);
const frontendEn: Generation = GenerationSchema.parse(frontendEnJson);
const backendPt: Generation = GenerationSchema.parse(backendPtJson);
const nurseEn: Generation = GenerationSchema.parse(nurseEnJson);

type CvText = Generation["cv"]["summary"];

/** Whether `experience.e1.0` is flagged when it reads as given. */
function isBulletRewritten(bullet: CvText): boolean {
  const gen = structuredClone(frontendEn);
  gen.cv.experience = [{ sourceId: "e1", bullets: [bullet] }];
  return detectRewritten(jane, gen).includes("experience.e1.0");
}

function isSummaryRewritten(summary: CvText): boolean {
  const gen = structuredClone(frontendEn);
  gen.cv.summary = summary;
  return detectRewritten(jane, gen).includes("summary");
}

const e1b1 = "Built reusable React components used across 4 internal apps";

describe("detectRewritten", () => {
  it("keeps a bullet that matches its source except case, spacing and punctuation", () => {
    expect(
      isBulletRewritten({
        text: "  built reusable React components, used across 4 internal   apps.",
        sourceIds: ["e1b1"],
      }),
    ).toBe(false);
  });

  it("flags a bullet whose wording changed", () => {
    expect(
      isBulletRewritten({
        text: "Created reusable React components used across 4 internal apps",
        sourceIds: ["e1b1"],
      }),
    ).toBe(true);
  });

  it("flags a line with two sources, even when the wording is unchanged", () => {
    expect(isBulletRewritten({ text: e1b1, sourceIds: ["e1b1", "k1"] })).toBe(
      true,
    );
  });

  it("counts a source cited twice as one", () => {
    expect(isBulletRewritten({ text: e1b1, sourceIds: ["e1b1", "e1b1"] })).toBe(
      false,
    );
  });

  it("flags a line whose only source is a skill", () => {
    expect(
      isBulletRewritten({ text: "Used React every day", sourceIds: ["k3"] }),
    ).toBe(true);
  });

  it("flags a bullet whose only source is a job rather than a bullet", () => {
    expect(
      isBulletRewritten({
        text: "Software Developer at Example Corp",
        sourceIds: ["e1"],
      }),
    ).toBe(true);
  });

  it("flags a line with no sources", () => {
    expect(isBulletRewritten({ text: e1b1, sourceIds: [] })).toBe(true);
  });

  it("compares a project with its description, not its name", () => {
    const [project] = jane.projects;
    if (project === undefined) throw new Error("No project");
    const { text } = project.description;
    const isRewritten = (sourceIds: string[]) => {
      const gen = structuredClone(frontendEn);
      gen.cv.projects = [{ sourceId: "p1", description: { text, sourceIds } }];
      return detectRewritten(jane, gen).includes("projects.p1");
    };
    expect(isRewritten(["p1d"])).toBe(false);
    expect(isRewritten(["p1"])).toBe(true);
  });

  it("flags a project that copies another project's description", () => {
    const text = "Online shop with a product catalogue";
    const profile = structuredClone(jane);
    profile.projects.push({
      id: "p2",
      name: "Shop",
      technologies: [],
      description: { id: "p2d", text },
    });
    const gen = structuredClone(frontendEn);
    gen.cv.projects = [
      { sourceId: "p1", description: { text, sourceIds: ["p2d"] } },
    ];
    expect(detectRewritten(profile, gen)).toContain("projects.p1");
  });

  it("always flags the headline", () => {
    const gen = structuredClone(frontendEn);
    gen.cv.headline = { text: jane.summary.text, sourceIds: ["s1"] };
    expect(detectRewritten(jane, gen)).toContain("headline");
  });

  it("compares the summary with the profile summary", () => {
    const sourceIds = [jane.summary.id];
    expect(isSummaryRewritten({ text: jane.summary.text, sourceIds })).toBe(
      false,
    );
    expect(isSummaryRewritten({ text: "Frontend developer.", sourceIds })).toBe(
      true,
    );
  });

  it("lists the rewritten paths in document order, never skills", () => {
    expect(detectRewritten(jane, frontendEn)).toEqual([
      "headline",
      "summary",
      "experience.e1.0",
      "projects.p1",
    ]);
  });

  it("flags translated lines", () => {
    expect(detectRewritten(jane, backendPt)).toEqual([
      "headline",
      "summary",
      "experience.e1.0",
      "experience.e1.1",
      "experience.e1.2",
      "experience.e2.0",
      "projects.p1",
    ]);
  });

  it("works the same for a profile outside tech", () => {
    expect(detectRewritten(nurse, nurseEn)).toEqual([
      "headline",
      "summary",
      "experience.e1.0",
      "experience.e2.0",
    ]);
  });
});
