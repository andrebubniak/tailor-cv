import { describe, expect, it } from "vitest";
import {
  containsTerm,
  extractNumbers,
  normalize,
  numberKey,
  sameTerm,
} from "./normalize";

describe("normalize", () => {
  it("lower-cases, strips diacritics, collapses whitespace and trims punctuation", () => {
    expect(normalize("  Café  React.JS! ")).toBe("cafe react.js");
    expect(normalize("Programação,\n\tavançada.")).toBe("programacao avancada");
  });

  it("keeps punctuation that is part of a term", () => {
    expect(normalize("(C++), C#. .NET; CI/CD: 30%!")).toBe(
      "c++ c# .net ci/cd 30%",
    );
  });

  it("drops punctuation-only words and leading ellipses", () => {
    expect(normalize("• Built — and shipped…  …fast")).toBe(
      "built and shipped fast",
    );
    expect(normalize(" - ")).toBe("");
  });

  it("does not apply aliases", () => {
    expect(normalize("JS and k8s")).toBe("js and k8s");
  });
});

describe("containsTerm", () => {
  it.each([
    ["Built apps in React.js", "React"],
    ["Postgres and Node", "PostgreSQL"],
    ["Set up CI/CD", "ci cd"],
    ["Set up ci cd pipelines", "CI/CD"],
    ["Deployed to k8s", "Kubernetes"],
    ["Wrote JS daily", "JavaScript"],
    ["Built with Node.js.", "node"],
    ["C++ and Rust", "C++"],
    ["Services in C#, mostly", "C#"],
    ["Worked with .NET.", ".NET"],
    ["Uses Next.js (App Router)", "Next.js"],
    ["React/Node stack", "React"],
    ["Java,Python;Go|Rust", "Python"],
    ["Python—and Go", "Python"],
    ["GraphQL-powered API", "GraphQL"],
    ["A React-based app", "React"],
    ["front-end work", "front end"],
    ["front end work", "front-end"],
    ["Non‑breaking React‑based UI", "React"],
    ["Cursos de Programação", "programacao"],
    ["Applied machine learning daily", "Machine Learning"],
  ])("finds the term in %j: %s", (text, term) => {
    expect(containsTerm(text, term)).toBe(true);
  });

  it.each([
    ["Reactive systems", "React"],
    ["JavaScript only", "Java"],
    ["Java only", "JavaScript"],
    ["C++ and C#", "C"],
    ["Plain C code", "C++"],
    ["Uses Next.js", "JavaScript"],
    ["Learning about machines", "Machine Learning"],
    ["NoSQL stores", "SQL"],
    ["Anything", ""],
    ["Anything", " - "],
  ])("does not find the term in %j: %s", (text, term) => {
    expect(containsTerm(text, term)).toBe(false);
  });
});

describe("sameTerm", () => {
  it("matches aliases and spellings", () => {
    expect(sameTerm("TS", "TypeScript")).toBe(true);
    expect(sameTerm("React.js", "react")).toBe(true);
    expect(sameTerm("CI/CD", "ci cd")).toBe(true);
  });

  it("rejects different or empty terms", () => {
    expect(sameTerm("Java", "JavaScript")).toBe(false);
    expect(sameTerm("React", "React Native")).toBe(false);
    expect(sameTerm("", "")).toBe(false);
  });
});

describe("extractNumbers", () => {
  it("keeps suffixes, separators and years", () => {
    expect(
      extractNumbers("cut load time by 30% across 4 apps in 2023"),
    ).toEqual(["30%", "4", "2023"]);
    expect(extractNumbers("1.5x faster, 1,200 users")).toEqual([
      "1.5x",
      "1,200",
    ]);
  });

  it("writes spaced percentages and multiplication signs one way", () => {
    expect(extractNumbers("30 % less, 2× more, 3X faster")).toEqual([
      "30%",
      "2x",
      "3x",
    ]);
  });

  it("does not treat an x between numbers as a suffix", () => {
    expect(extractNumbers("1920x1080")).toEqual(["1920", "1080"]);
  });

  it("ignores digits inside numeronyms such as k8s", () => {
    expect(extractNumbers("k8s, i18n and a11y")).toEqual([]);
    expect(extractNumbers("S3, x10 and 200k")).toEqual(["3", "10", "200"]);
  });

  it("returns an empty list when there are no numbers", () => {
    expect(extractNumbers("no metrics")).toEqual([]);
  });
});

describe("numberKey", () => {
  it.each([
    ["1,200", "1200"],
    ["1.200", "1200"],
    ["1200", "1200"],
    ["1,234,567", "1234567"],
    ["1.200,5", "1200.5"],
    ["1.5x", "1.5x"],
    ["1,5x", "1.5x"],
    ["15x", "15x"],
    ["2,50", "2.50"],
    ["30%", "30%"],
  ])("reduces %s to %s", (number, key) => {
    expect(numberKey(number)).toBe(key);
  });

  it("keeps decimals apart from whole numbers", () => {
    expect(numberKey("1.5x")).not.toBe(numberKey("15x"));
    expect(numberKey("1.5")).not.toBe(numberKey("15"));
  });
});
