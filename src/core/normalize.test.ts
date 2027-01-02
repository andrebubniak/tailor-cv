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
    ["GraphQL's schema", "GraphQL"],
    ["GraphQL’s schema", "GraphQL"],
    ["GRAPHQL'S SCHEMA", "GraphQL"],
    ["React+Redux", "React"],
    ["HTML&CSS", "CSS"],
    ["React·GraphQL", "GraphQL"],
    ["React•GraphQL", "GraphQL"],
    ["Java® certified", "Java"],
    ["Oracle™ databases", "Oracle"],
    ["Java© code", "Java"],
    ["the `GraphQL` layer", "GraphQL"],
    ["#GraphQL", "GraphQL"],
    ["(#GraphQL)", "GraphQL"],
    ["R&D team", "R"],
    ["ReactJS apps", "React"],
    ["NodeJS services", "Node.js"],
    ["NodeJS services", "node"],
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
    ["C++Builder", "C"],
    ["C#'s runtime", "C"],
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
    expect(extractNumbers("S3, x10 and 200k")).toEqual(["3", "10", "200k"]);
  });

  it.each([
    ["10k users", "10k"],
    ["10K users", "10k"],
    ["10M users", "10m"],
    ["10 million users", "10m"],
    ["2 milhões de acessos", "2m"],
    ["1 milhão de acessos", "1m"],
    ["1,5 Bilhão", "1,5b"],
    ["3 bilhões", "3b"],
    ["$2B and", "2b"],
    ["$2bn and", "2b"],
    ["2 billion rows", "2b"],
    ["10 mil usuários", "10k"],
    ["10k+ users", "10k+"],
    ["50+ clients", "50+"],
    ["x10faster", "10"],
    ["10km, 10ms or 10MB", "10"],
  ])("reads %j as %s", (text, number) => {
    expect(extractNumbers(text)[0]).toBe(number);
  });

  const key = (text: string) => numberKey(extractNumbers(text)[0] ?? "");

  it.each([
    [
      "m",
      [
        "10m",
        "10 M",
        "10-M",
        "10 million",
        "10 millions",
        "10-million",
        "10-million-user",
      ],
    ],
    [
      "m",
      ["10 mi", "10MM", "10mm", "10mn", "10 Mn", "10 MILLIONS", "10 milhões"],
    ],
    [
      "k",
      [
        "10k",
        "10 K",
        "10-K",
        "10 thousand",
        "10 Thousands",
        "10-thousand",
        "10 mil",
      ],
    ],
    ["b", ["10b", "10 B", "10 billion", "10 billions", "10-billion", "10 bn"]],
  ])("reads every spelling of the %s magnitude", (unit, spellings) => {
    for (const spelling of spellings) {
      expect([spelling, key(`${spelling} users`)]).toEqual([
        spelling,
        `10${unit}`,
      ]);
    }
  });

  it.each([
    ["10\u2011million", "10m"],
    ["10\u2013million", "10m"],
    ["10\u2011M", "10m"],
    ["10\u00a0million", "10m"],
    ["10 k", "10k"],
    ["10-k", "10k"],
    ["10 trillion", "10t"],
    ["10 Trillions", "10t"],
    ["10-trillion", "10t"],
    ["10 trilhão", "10t"],
    ["10 trilhões", "10t"],
  ])("reads %j as %s users", (text, number) => {
    expect(extractNumbers(`${text} users`)).toEqual([number]);
  });

  it.each(["10 M&A deals", "10M&A deals", "10 B&B stays", "10 K&R copies"])(
    'does not read the letter before "&" in %j as a magnitude',
    (text) => {
      expect(extractNumbers(text)).toEqual(["10"]);
    },
  );

  it.each(["10 m", "10-m", "10 b"])(
    "needs a capital for a detached letter: %j is not a magnitude",
    (text) => {
      expect(extractNumbers(text)).toEqual(["10"]);
    },
  );

  it.each([
    ["x10k", "10k"],
    ["x100M", "100m"],
    ["X10K", "10k"],
  ])("reads the multiplier in %s", (text, number) => {
    expect(extractNumbers(text)).toEqual([number]);
  });

  it("keeps magnitudes and open-ended counts apart", () => {
    const keys = ["10", "10k", "10M", "10B", "10+", "200k", "200,000"].map(
      (text) => numberKey(extractNumbers(text)[0] ?? ""),
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("returns an empty list when there are no numbers", () => {
    expect(extractNumbers("no metrics")).toEqual([]);
  });

  it("reads numbers written as words, in order with the digits", () => {
    expect(extractNumbers("Led three teams of 12 across twenty wards")).toEqual(
      ["three", "12", "twenty"],
    );
    expect(extractNumbers("a dozen stores and hundreds of clients")).toEqual([
      "dozen",
      "hundreds",
    ]);
  });

  it("leaves out one and its forms", () => {
    expect(extractNumbers("one ward, um hospital, uma loja, uno, una")).toEqual(
      [],
    );
  });

  it.each([
    ["en", "twelve beds and two shifts", ["twelve", "two"]],
    [
      "pt-BR",
      "Três lojas, doze vendedores, uma dúzia de clientes",
      ["Três", "doze", "dúzia"],
    ],
    [
      "es",
      "dos tiendas, once turnos y una docena de clientes",
      ["dos", "once", "docena"],
    ],
  ])("reads the number words of %s", (language, text, numbers) => {
    expect(extractNumbers(text, language)).toEqual(numbers);
  });

  it("reads a word that is plain in another language only in its own", () => {
    expect(extractNumbers("dos clientes", "pt-BR")).toEqual([]);
    expect(extractNumbers("once a week", "en")).toEqual([]);
    expect(extractNumbers("dos clientes, once a week")).toEqual([]);
    expect(extractNumbers("dos clientes", "es")).toEqual(["dos"]);
  });

  it("reads every list, ambiguous words included, for all", () => {
    expect(extractNumbers("dos clientes, once a week, doce", "all")).toEqual([
      "dos",
      "once",
      "doce",
    ]);
  });

  it.each([
    "two-person team",
    "two-factor login",
    "a three-tier model",
    "the Two-Step plan",
  ])("does not read the number word of the compound in %j", (text) => {
    expect(extractNumbers(text, "en")).toEqual([]);
  });

  it("reads a number word joined to a unit of time, or to another number", () => {
    expect(
      extractNumbers("a two-year contract, three-month plan", "en"),
    ).toEqual(["two", "three"]);
    expect(extractNumbers("two–three shifts", "en")).toEqual(["two", "three"]);
  });

  it("reads twenty-five as one number", () => {
    expect(
      extractNumbers("twenty-five beds and twenty-one nurses", "en"),
    ).toEqual(["twenty-five", "twenty-one"]);
    expect(numberKey("twenty-five")).toBe("25");
    expect(numberKey("Twenty-One")).toBe("21");
  });

  it("still reads plain counts", () => {
    expect(extractNumbers("two years, twelve beds", "en")).toEqual([
      "two",
      "twelve",
    ]);
  });

  it("reads no words for a language without a list, or for none", () => {
    expect(extractNumbers("zwölf Betten, twelve beds", "de")).toEqual([]);
    expect(extractNumbers("twelve beds, 12 rooms", "none")).toEqual(["12"]);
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

  it.each([
    ["twelve", "12"],
    ["Twelve", "12"],
    ["doze", "12"],
    ["docena", "12"],
    ["dozen", "12"],
    ["três", "3"],
    ["dieciséis", "16"],
    ["hundreds", "100"],
    ["cem", "100"],
  ])("gives the number word %s the key of %s", (word, digits) => {
    expect(numberKey(word)).toBe(numberKey(digits));
  });

  it("keeps decimals apart from whole numbers", () => {
    expect(numberKey("1.5x")).not.toBe(numberKey("15x"));
    expect(numberKey("1.5")).not.toBe(numberKey("15"));
  });
});
