import { describe, expect, it } from "vitest";

import { validateProfileForm } from "@/core/profile-form";
import { ensureIds, ProfileContentSchema } from "@/core/schemas/profile";

import janeJson from "../../../../tests/fixtures/jane-example.profile.json";
import nurseJson from "../../../../tests/fixtures/nurse.profile.json";
import sparseJson from "../../../../tests/fixtures/sparse.profile.json";
import { fieldId, fromEditor, move, toEditor } from "./form-state";

const editor = (content: unknown) =>
  toEditor({
    name: "Profile",
    tagline: "",
    content: ProfileContentSchema.parse(content),
  });

describe("toEditor and fromEditor", () => {
  it.each([
    ["Jane", janeJson],
    ["the nurse", nurseJson],
    ["the sparse profile", sparseJson],
  ])("give %s back unchanged, ids included", (_, fixture) => {
    const { content } = fromEditor(editor(fixture));
    expect(ensureIds(content)).toEqual(ProfileContentSchema.parse(fixture));
  });

  it("splits dates into month and year; a null end is Present", () => {
    const [current, past] = editor(janeJson).experience;
    expect(current).toMatchObject({
      start: { month: "03", year: "2023" },
      end: { month: "", year: "" },
      present: true,
    });
    expect(past).toMatchObject({
      end: { month: "02", year: "2023" },
      present: false,
    });
  });

  it("keeps an unknown start, end and years unknown", () => {
    const content = ProfileContentSchema.parse(janeJson);
    content.experience[1]!.start = null;
    content.experience[1]!.end = "";
    content.education[0]!.startYear = null;
    const state = editor(content);
    expect(state.experience[1]).toMatchObject({
      start: { month: "", year: "" },
      end: { month: "", year: "" },
      present: false,
    });
    expect(state.education[0]!.startYear).toBe("");

    const back = fromEditor(state).content;
    expect(back.experience[1]).toMatchObject({ start: null, end: "" });
    expect(back.education[0]).toMatchObject({ startYear: null });
  });

  it("leaves a half-filled date or a non-numeric year for Save to flag", () => {
    const state = editor(janeJson);
    state.experience[0]!.start = { month: "", year: "2023" };
    state.experience[1]!.end = { month: "05", year: "" };
    state.education[0]!.endYear = "20x2";

    const result = validateProfileForm(fromEditor(state));
    expect(result.ok ? {} : result.fieldErrors).toEqual({
      "content.experience.0.start": "validation.date",
      "content.experience.1.end": "validation.date",
      "content.education.0.endYear": "validation.year",
    });
  });

  it("drops empty links and trims typed ones", () => {
    const state = editor(janeJson);
    state.contact.github = "  ";
    state.contact.linkedin = " linkedin.com/in/jane ";
    expect(fromEditor(state).content.contact.links).toStrictEqual({
      linkedin: "linkedin.com/in/jane",
    });
  });

  it("gives new items no id, so Save assigns the next free one", () => {
    const state = editor(janeJson);
    state.skills.push({ key: "new", name: "Docker" });
    const skills = ensureIds(fromEditor(state).content).skills;
    expect(skills.at(-1)).toEqual({ id: "k9", name: "Docker" });
  });
});

describe("helpers", () => {
  it("move keeps the others in order and ignores moves past the ends", () => {
    expect(move(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(move(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    const items = ["a"];
    expect(move(items, 0, -1)).toBe(items);
  });

  it("fieldId turns a field path into an element id", () => {
    expect(fieldId("content.contact.email")).toBe(
      "field-content-contact-email",
    );
  });
});
