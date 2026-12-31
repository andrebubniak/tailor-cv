import { describe, expect, it } from "vitest";

import { draftToInput, ProfileDraftSchema } from "@/core/schemas/ai";
import { ensureIds, type ProfileContent } from "@/core/schemas/profile";

import { toExtraction } from "../../helpers/extraction";
import janeProfile from "../jane-example.profile.json";
import nurseProfile from "../nurse.profile.json";
import janeExtraction from "./jane-example.json";
import nurseExtraction from "./nurse-example.json";

// The end-to-end mock replays these files as Claude's answer for the sample
// CVs, so each one must become exactly its stored profile once read.
describe.each([
  ["jane-example", janeExtraction, janeProfile, "React + TypeScript"],
  ["nurse-example", nurseExtraction, nurseProfile, "Registered Nurse"],
])("extractions/%s.json", (_name, extraction, profile, tagline) => {
  it("is a valid extraction", () => {
    expect(ProfileDraftSchema.safeParse(extraction).success).toBe(true);
  });

  it("is the extraction of its stored profile", () => {
    expect(extraction).toEqual(
      toExtraction(profile as ProfileContent, tagline),
    );
  });

  it("reads back as the stored profile", () => {
    const { tagline: read, content } = draftToInput(
      ProfileDraftSchema.parse(extraction),
    );
    expect(read).toBe(tagline);
    expect(ensureIds(content)).toEqual(profile);
  });
});
