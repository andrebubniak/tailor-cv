import { describe, expect, it } from "vitest";

import { extractNames, isAllowedName } from "./names";

describe("extractNames", () => {
  it.each([
    ["acronyms", "Holds ACLS and works in the ICU", ["ACLS", "ICU"]],
    [
      "mixed case",
      "Built iOS apps on PostgreSQL for McKinsey",
      ["iOS", "PostgreSQL", "McKinsey"],
    ],
    [
      "letters with digits",
      "Audited to ISO9001, stored in S3 on k8s",
      ["ISO9001", "S3", "k8s"],
    ],
    [
      "capitalised words",
      "Cared for patients at Lakemont Clinic in Porto",
      ["Lakemont", "Clinic", "Porto"],
    ],
    [
      "names joined by punctuation",
      "Shipped with Node.js, C++ and AT&T",
      ["Node.js", "C++", "AT&T"],
    ],
  ])("finds %s", (_kind, text, names) => {
    expect(extractNames(text, "en")).toEqual(names);
  });

  it("skips the first word of a sentence or list item", () => {
    expect(
      extractNames("Led the ward. Trained staff; Managed stock · Sales", "en"),
    ).toEqual([]);
    expect(extractNames("Nurse – Patient care", "en")).toEqual([]);
  });

  it.each([
    [
      "en",
      "Trained under Dr. Lakemont at St. Brigid, later Acme Inc. Marlow",
      ["Lakemont", "Brigid", "Acme", "Marlow"],
    ],
    ["en", "Sold to Harbor Ltd. Vance and Co.", ["Harbor", "Vance"]],
    [
      "pt-BR",
      "Atendeu o Sr. Lakemont e a Sra. Vance com a Dra. Brigid",
      ["Lakemont", "Vance", "Brigid"],
    ],
    [
      "es",
      "Trabajó con el Sr. Lakemont y la Dra. Brigid",
      ["Lakemont", "Brigid"],
    ],
  ])(
    "does not end a sentence at a title or company abbreviation (%s)",
    (language, text, names) => {
      expect(extractNames(text, language)).toEqual(names);
    },
  );

  it("still finds an acronym or mixed-case word that starts a sentence", () => {
    expect(extractNames("ACLS certified. PostgreSQL tuned.", "en")).toEqual([
      "ACLS",
      "PostgreSQL",
    ]);
  });

  it("ignores plain words, one letter, numbers and multipliers", () => {
    expect(
      extractNames(
        "Served 1,200 clients, a new ward, 10k users, x10 faster, I led",
        "en",
      ),
    ).toEqual([]);
  });

  it("drops a possessive and splits hyphenated words", () => {
    expect(extractNames("Led the Lakemont's non-ICU wards", "en")).toEqual([
      "Lakemont",
      "ICU",
    ]);
  });

  it("finds a Latin name inside text in a script without case", () => {
    expect(extractNames("使用Kubernetes部署", "ja")).toEqual(["Kubernetes"]);
  });

  it.each(["de", "de-AT", "lb"])(
    "does not take capitalised nouns for names in %s",
    (language) => {
      expect(
        extractNames(
          "Betreute Patienten auf der Station, mit ACLS und PostgreSQL",
          language,
        ),
      ).toEqual(["ACLS", "PostgreSQL"]);
    },
  );
});

describe("isAllowedName", () => {
  it.each([
    "English",
    "Inglês",
    "Español",
    "espanhol",
    "Monday",
    "sábado",
    "March",
  ])("allows %s", (word) => {
    expect(isAllowedName(word)).toBe(true);
  });

  it("allows no names of organisations, tools or places", () => {
    expect(isAllowedName("Lakemont")).toBe(false);
    expect(isAllowedName("Kubernetes")).toBe(false);
  });
});
