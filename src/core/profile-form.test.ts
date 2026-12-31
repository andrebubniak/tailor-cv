import { describe, expect, it } from "vitest";

import { validateProfileForm } from "@/core/profile-form";
import {
  ProfileContentSchema,
  type ProfileContentInput,
} from "@/core/schemas/profile";

import janeJson from "../../tests/fixtures/jane-example.profile.json";
import nurseJson from "../../tests/fixtures/nurse.profile.json";

const content = (): ProfileContentInput =>
  structuredClone(ProfileContentSchema.parse(janeJson));
const form = (change: (c: ProfileContentInput) => void = () => {}) => {
  const value = content();
  change(value);
  return { name: "Frontend", tagline: "React + Next.js", content: value };
};
const errorsOf = (input: unknown) => {
  const result = validateProfileForm(input);
  return result.ok ? {} : result.fieldErrors;
};

describe("validateProfileForm", () => {
  it.each([
    ["Jane", janeJson],
    ["the nurse", nurseJson],
  ])("accepts %s as stored", (_, fixture) => {
    const result = validateProfileForm({
      name: "Profile",
      tagline: "",
      content: fixture,
    });
    expect(result.ok).toBe(true);
  });

  it("returns the parsed form", () => {
    const result = validateProfileForm({ ...form(), name: "  Frontend " });
    expect(result).toEqual({
      ok: true,
      data: expect.objectContaining({ name: "  Frontend " }),
    });
  });

  it("maps each issue to a message key at its field path", () => {
    expect(
      errorsOf({
        ...form((c) => {
          c.contact.fullName = " ";
          c.contact.email = "jane@";
          c.contact.links.github = "not a link";
          c.summary.text = "x".repeat(1201);
          c.experience[0]!.start = "2023-";
          c.experience[1]!.end = "2023";
          c.education[0]!.startYear = 1800;
        }),
        name: "",
      }),
    ).toEqual({
      name: "validation.required",
      "content.contact.fullName": "validation.required",
      "content.contact.email": "validation.email",
      "content.contact.links.github": "validation.url",
      "content.summary.text": "validation.tooLong",
      "content.experience.0.start": "validation.date",
      "content.experience.1.end": "validation.date",
      "content.education.0.startYear": "validation.year",
    });
  });

  it.each(["0000-01", "9999-12", "1899-12", "2101-01"])(
    "rejects the year of %s like education does (1900–2100)",
    (date) => {
      expect(
        errorsOf(
          form((c) => {
            c.experience[0]!.start = date;
            c.experience[1]!.end = date;
          }),
        ),
      ).toEqual({
        "content.experience.0.start": "validation.date",
        "content.experience.1.end": "validation.date",
      });
    },
  );

  it("accepts the first and last years of the range", () => {
    expect(
      errorsOf(
        form((c) => {
          c.experience[0]!.start = "1900-01";
          c.experience[1]!.end = "2100-12";
        }),
      ),
    ).toEqual({});
  });

  it("asks for an email that is missing rather than calling it invalid", () => {
    expect(errorsOf(form((c) => (c.contact.email = "")))).toEqual({
      "content.contact.email": "validation.required",
    });
  });

  it("flags lists that are too long", () => {
    expect(
      errorsOf(
        form((c) => {
          c.skills = Array.from({ length: 81 }, (_, i) => ({ name: `S${i}` }));
        }),
      ),
    ).toEqual({ "content.skills": "validation.tooMany" });
  });

  it("accepts the gaps a CV may leave: unknown start, end and years", () => {
    expect(
      errorsOf(
        form((c) => {
          c.experience[0]!.start = null;
          c.experience[1]!.start = null;
          c.experience[1]!.end = "";
          c.education[0]!.startYear = null;
          c.education[0]!.endYear = null;
        }),
      ),
    ).toEqual({});
  });

  it("keeps the first issue of a field and never echoes values", () => {
    const errors = errorsOf(
      form((c) => (c.contact.email = `${"a".repeat(260)}@x`)),
    );
    expect(Object.keys(errors)).toEqual(["content.contact.email"]);
    expect(JSON.stringify(errors)).not.toContain("aaaa");
  });

  it("rejects input that is not a form at all", () => {
    expect(errorsOf(null)).toEqual({ "": "validation.invalid" });
    expect(errorsOf({ ...form(), profileId: "1" })).toEqual({
      profileId: "validation.invalid",
    });
  });
});
