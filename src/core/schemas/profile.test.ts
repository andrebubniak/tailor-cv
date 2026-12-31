import { describe, expect, expectTypeOf, it } from "vitest";

import {
  ensureIds,
  ProfileContentInputSchema,
  ProfileContentSchema,
  ProfileDraftContentSchema,
  ProfileFormSchema,
  type ProfileDraftContent,
  YearMonthSchema,
  type ProfileContent,
  type ProfileContentInput,
} from "@/core/schemas/profile";

import janeJson from "../../../tests/fixtures/jane-example.profile.json";
import sparseJson from "../../../tests/fixtures/sparse.profile.json";

const jane = () => ProfileContentSchema.parse(structuredClone(janeJson));
const janeInput = (): ProfileContentInput => jane();

const accepts = (change: (content: ProfileContent) => void) => {
  const content = jane();
  change(content);
  return ProfileContentSchema.safeParse(content).success;
};

const allIds = (content: ProfileContent) => [
  content.summary.id,
  ...content.experience.flatMap((e) => [e.id, ...e.bullets.map((b) => b.id)]),
  ...content.projects.flatMap((p) => [p.id, p.description.id]),
  ...content.education.map((d) => d.id),
  ...content.skills.map((k) => k.id),
];

const repeat = <T>(count: number, item: T) =>
  Array.from({ length: count }, () => item);

describe("ProfileContentSchema", () => {
  it.each([
    ["jane-example", janeJson],
    ["sparse", sparseJson],
  ])("parses the %s fixture unchanged", (_name, fixture) => {
    expect(ProfileContentSchema.parse(fixture)).toEqual(fixture);
  });

  it("accepts end: null and rejects month 13", () => {
    expect(accepts((c) => (c.experience[0]!.end = null))).toBe(true);
    expect(accepts((c) => (c.experience[0]!.end = "2023-13"))).toBe(false);
    expect(YearMonthSchema.safeParse("2023-12").success).toBe(true);
    expect(YearMonthSchema.safeParse("2023-00").success).toBe(false);
  });

  it("accepts an end date the CV does not state, as an empty string", () => {
    expect(accepts((c) => (c.experience[1]!.end = ""))).toBe(true);
    expect(
      ProfileContentInputSchema.safeParse({
        ...janeInput(),
        experience: [{ ...janeInput().experience[1]!, end: "" }],
      }).success,
    ).toBe(true);
    expect(accepts((c) => (c.experience[1]!.end = "2023"))).toBe(false);
  });

  it("requires a full name and a valid email", () => {
    expect(accepts((c) => Reflect.deleteProperty(c.contact, "email"))).toBe(
      false,
    );
    expect(accepts((c) => (c.contact.email = ""))).toBe(false);
    expect(accepts((c) => (c.contact.email = "jane@"))).toBe(false);
    expect(accepts((c) => (c.contact.fullName = "  "))).toBe(false);
  });

  it("allows everything else to be empty", () => {
    expect(
      ProfileContentSchema.safeParse({
        contact: {
          fullName: "Jane Example",
          email: "jane@example.com",
          phone: "",
          links: { linkedin: "", github: "", portfolio: "" },
        },
        summary: { id: "s1", text: "" },
        experience: [],
        projects: [],
        education: [],
        skills: [],
      }).success,
    ).toBe(true);
  });

  it.each([
    "github.com/jane-example",
    "https://www.linkedin.com/in/jane-example/",
    "http://jane.example.com:8080/cv?lang=en",
  ])("accepts the link %s as typed", (link) => {
    const content = jane();
    content.contact.links.portfolio = link;
    expect(ProfileContentSchema.parse(content).contact.links.portfolio).toBe(
      link,
    );
  });

  it.each([
    "jane",
    "not a url.com",
    "javascript:alert(1)",
    "mailto:jane@example.com",
    "ftp://example.com",
    `example.com/${"a".repeat(300)}`,
  ])("rejects the link %s", (link) => {
    expect(accepts((c) => (c.contact.links.portfolio = link))).toBe(false);
  });

  it.each<[string, number, (c: ProfileContent, text: string) => void]>([
    ["fullName", 100, (c, t) => (c.contact.fullName = t)],
    ["phone", 40, (c, t) => (c.contact.phone = t)],
    ["summary", 1200, (c, t) => (c.summary.text = t)],
    ["role", 120, (c, t) => (c.experience[0]!.role = t)],
    ["company", 120, (c, t) => (c.experience[0]!.company = t)],
    ["bullet", 400, (c, t) => (c.experience[0]!.bullets[0]!.text = t)],
    ["project name", 120, (c, t) => (c.projects[0]!.name = t)],
    [
      "project description",
      400,
      (c, t) => (c.projects[0]!.description.text = t),
    ],
    ["technology", 40, (c, t) => (c.projects[0]!.technologies = [t])],
    ["degree", 120, (c, t) => (c.education[0]!.degree = t)],
    ["institution", 120, (c, t) => (c.education[0]!.institution = t)],
    ["skill", 40, (c, t) => (c.skills[0]!.name = t)],
  ])("limits %s to %i characters", (_field, max, set) => {
    expect(accepts((c) => set(c, "a".repeat(max)))).toBe(true);
    expect(accepts((c) => set(c, "a".repeat(max + 1)))).toBe(false);
  });

  it("limits email to 254 characters", () => {
    const domain = `${repeat(3, "b".repeat(60)).join(".")}.com`;
    const email = (length: number) =>
      `${"a".repeat(length - domain.length - 1)}@${domain}`;
    expect(accepts((c) => (c.contact.email = email(254)))).toBe(true);
    expect(accepts((c) => (c.contact.email = email(255)))).toBe(false);
  });

  it.each<[string, number, (c: ProfileContent, count: number) => void]>([
    ["experience", 20, (c, n) => (c.experience = repeat(n, c.experience[0]!))],
    ["projects", 20, (c, n) => (c.projects = repeat(n, c.projects[0]!))],
    ["education", 10, (c, n) => (c.education = repeat(n, c.education[0]!))],
    ["skills", 80, (c, n) => (c.skills = repeat(n, c.skills[0]!))],
    [
      "bullets per item",
      12,
      (c, n) =>
        (c.experience[0]!.bullets = repeat(n, c.experience[0]!.bullets[0]!)),
    ],
    [
      "technologies",
      20,
      (c, n) => (c.projects[0]!.technologies = repeat(n, "React")),
    ],
  ])("limits %s to %i entries", (_field, max, set) => {
    expect(accepts((c) => set(c, max))).toBe(true);
    expect(accepts((c) => set(c, max + 1))).toBe(false);
  });

  it("accepts whole four-digit years and an open end year", () => {
    expect(accepts((c) => (c.education[0]!.endYear = null))).toBe(true);
    for (const year of [1899, 2101, 2020.5]) {
      expect(accepts((c) => (c.education[0]!.startYear = year))).toBe(false);
    }
  });

  it("accepts a missing start date (never invented)", () => {
    expect(accepts((c) => (c.experience[0]!.start = null))).toBe(true);
    expect(accepts((c) => (c.education[0]!.startYear = null))).toBe(true);
    expect(
      ProfileContentInputSchema.safeParse({
        ...janeInput(),
        experience: [{ ...janeInput().experience[0]!, start: null }],
        education: [{ ...janeInput().education[0]!, startYear: null }],
      }).success,
    ).toBe(true);
  });

  it("still rejects a malformed start date", () => {
    expect(accepts((c) => (c.experience[0]!.start = ""))).toBe(false);
  });

  it("requires ids in the format of their slot", () => {
    expect(accepts((c) => (c.summary.id = "s2"))).toBe(false);
    expect(accepts((c) => (c.skills[0]!.id = "e1"))).toBe(false);
    expect(accepts((c) => Reflect.deleteProperty(c.summary, "id"))).toBe(false);
  });
});

describe("ProfileDraftContentSchema", () => {
  const lenient = () => {
    const content = jane();
    content.contact.email = "";
    content.contact.links.github = "not a link";
    content.summary.text = "x".repeat(1300);
    content.experience[0]!.start = "Mar 2023";
    content.experience[0]!.end = "";
    content.education[0]!.startYear = 23;
    content.skills = Array.from({ length: 81 }, (_, i) => ({
      id: `k${i + 1}`,
      name: "y".repeat(50),
    }));
    return content;
  };

  it("accepts a stored profile", () => {
    expect(ProfileDraftContentSchema.safeParse(jane()).success).toBe(true);
  });

  it("accepts the gaps the review form fixes, which a save rejects", () => {
    expect(ProfileDraftContentSchema.safeParse(lenient()).success).toBe(true);
    expect(ProfileContentSchema.safeParse(lenient()).success).toBe(false);
  });

  it("still checks the structure and requires ids", () => {
    const missingId = lenient();
    Reflect.deleteProperty(missingId.skills[0]!, "id");
    expect(ProfileDraftContentSchema.safeParse(missingId).success).toBe(false);
    const wrongType = lenient() as unknown as { summary: unknown };
    wrongType.summary = "plain text";
    expect(ProfileDraftContentSchema.safeParse(wrongType).success).toBe(false);
  });

  it("has the same TypeScript shape as the stored profile", () => {
    expectTypeOf<ProfileDraftContent>().toEqualTypeOf<ProfileContent>();
  });
});

describe("ensureIds", () => {
  it("fills missing ids with the next free ones", () => {
    const input = janeInput();
    const second = input.experience[1]!;
    delete second.id;
    delete second.bullets[0]!.id;
    input.experience[0]!.bullets.push({ text: "Reviewed pull requests" });
    input.skills.push({ name: "Docker" });

    const result = ensureIds(ProfileContentInputSchema.parse(input));

    expect(result.experience[1]!.id).toBe("e2");
    expect(result.experience[1]!.bullets[0]!.id).toBe("e2b1");
    expect(result.experience[0]!.bullets[3]!.id).toBe("e1b4");
    expect(result.skills[8]!.id).toBe("k9");
    expect(new Set(allIds(result)).size).toBe(allIds(result).length);
    expect(ProfileContentSchema.parse(result)).toEqual(result);
  });

  it("never renumbers existing ids, whatever their order or gaps", () => {
    const input = janeInput();
    input.experience.reverse();
    input.experience[1]!.bullets.splice(0, 2);
    input.skills = [{ name: "Docker" }, { id: "k5", name: "Node.js" }];

    const result = ensureIds(input);

    expect(result.experience.map((e) => e.id)).toEqual(["e2", "e1"]);
    expect(result.experience[1]!.bullets.map((b) => b.id)).toEqual(["e1b3"]);
    expect(result.skills.map((k) => k.id)).toEqual(["k6", "k5"]);
  });

  it("numbers everything from 1 when no id is given", () => {
    const result = ensureIds({
      ...janeInput(),
      summary: { text: "" },
      projects: [
        { name: "A", technologies: [], description: { text: "a" } },
        { name: "B", technologies: [], description: { text: "b" } },
      ],
      education: [
        { degree: "", institution: "", startYear: 2020, endYear: null },
      ],
    });

    expect(result.summary.id).toBe("s1");
    expect(result.projects.map((p) => [p.id, p.description.id])).toEqual([
      ["p1", "p1d"],
      ["p2", "p2d"],
    ]);
    expect(result.education[0]!.id).toBe("d1");
  });

  it("replaces duplicated or wrongly formatted ids", () => {
    const input = janeInput();
    input.summary.id = "x";
    input.skills = [
      { id: "k1", name: "React" },
      { id: "k1", name: "Copy" },
      { id: "e7", name: "Wrong slot" },
    ];
    input.projects[0]!.description.id = "p9d";
    // A bullet id that belongs to another experience item.
    input.experience[1]!.bullets[0]!.id = "e1b9";

    const result = ensureIds(input);

    expect(result.summary.id).toBe("s1");
    expect(result.skills.map((k) => k.id)).toEqual(["k1", "k2", "k3"]);
    expect(result.projects[0]!.description.id).toBe("p1d");
    expect(result.experience[1]!.bullets[0]!.id).toBe("e2b1");
    expect(result.experience[0]!.bullets[0]!.id).toBe("e1b1");
  });
});

describe("ProfileFormSchema", () => {
  const form = () => ({
    name: "Frontend",
    tagline: "",
    content: janeInput(),
  });
  const ok = (value: object) => ProfileFormSchema.safeParse(value).success;

  it("accepts a new or existing profile", () => {
    expect(ok(form())).toBe(true);
    expect(
      ok({
        ...form(),
        profileId: "3f2b8c1e-9d4a-4f6b-8a2c-1e5d7b9c0a12",
        pendingFileKey: "upload-1",
      }),
    ).toBe(true);
  });

  it("accepts the source file name of a new upload", () => {
    expect(ok({ ...form(), sourceFileName: "Jane CV.pdf" })).toBe(true);
    expect(ok({ ...form(), sourceFileName: "a".repeat(256) })).toBe(false);
  });

  it("enforces name, tagline and profileId rules", () => {
    expect(ok({ ...form(), name: "" })).toBe(false);
    expect(ok({ ...form(), name: "a".repeat(61) })).toBe(false);
    expect(ok({ ...form(), tagline: "a".repeat(61) })).toBe(false);
    expect(ok({ ...form(), profileId: "1" })).toBe(false);
  });
});
