import { describe, expect, it } from "vitest";

import { chunkString } from "../../tests/helpers/chunk";
import extraction from "../../tests/fixtures/extractions/jane-example.json";
import backendPt from "../../tests/fixtures/generations/backend-pt.json";
import frontendEn from "../../tests/fixtures/generations/frontend-en.json";

import { createSectionTracker } from "./json-sections";

function track(chunks: string[]): [string, unknown][] {
  const sections: [string, unknown][] = [];
  const tracker = createSectionTracker((key, value) => {
    sections.push([key, value]);
  });
  for (const chunk of chunks) tracker.push(chunk);
  return sections;
}

/** Writes every non-ASCII character as a \uXXXX escape. */
function escapeNonAscii(json: string): string {
  return json.replace(
    /[\u0080-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

const SIZES = [1, 2, 3, 7, 64, 10_000];

describe("createSectionTracker", () => {
  it.each(SIZES)("emits each generation section at chunk size %i", (size) => {
    const sections = track(chunkString(JSON.stringify(frontendEn), size));

    expect(sections.map(([key]) => key)).toEqual([
      "job",
      "keywords",
      "requirements",
      "cv",
      "labels",
    ]);
    expect(sections).toStrictEqual(Object.entries(frontendEn));
  });

  it.each([1, 7])("emits the extraction sections at chunk size %i", (size) => {
    const json = JSON.stringify(extraction, null, 2);

    const sections = track(chunkString(json, size));

    expect(sections.map(([key]) => key)).toEqual([
      "contact",
      "tagline",
      "summary",
      "experience",
      "projects",
      "education",
      "skills",
    ]);
    expect(sections).toStrictEqual(Object.entries(extraction));
  });

  it("is not fooled by structural characters and escapes inside strings", () => {
    const source = {
      summary: 'a "}, "x": {" b \\" c : , } { ] [ \\',
      nested: { list: ['}],"', "\\"] },
      'odd "key": {}': 1,
    };

    const sections = track(chunkString(JSON.stringify(source), 1));

    expect(sections).toStrictEqual(Object.entries(source));
  });

  it("decodes Portuguese characters split one unit at a time", () => {
    const json = JSON.stringify(backendPt);
    expect(json).toMatch(/ç/);
    expect(json).toMatch(/ã/);

    expect(track(chunkString(json, 1))).toStrictEqual(
      Object.entries(backendPt),
    );
  });

  it.each(SIZES)("survives a split inside a \\u escape (size %i)", (size) => {
    const json = escapeNonAscii(JSON.stringify(backendPt));
    expect(json).toContain("\\u00e7");

    expect(track(chunkString(json, size))).toStrictEqual(
      Object.entries(backendPt),
    );
  });

  it("emits top-level scalar values", () => {
    const json = '{"s":"x","n":-1.5e3,"t":true,"f":false,"z":null}';

    expect(track(chunkString(json, 1))).toStrictEqual([
      ["s", "x"],
      ["n", -1500],
      ["t", true],
      ["f", false],
      ["z", null],
    ]);
  });

  it("emits a section as soon as its value is terminated", () => {
    const sections: string[] = [];
    const tracker = createSectionTracker((key) => sections.push(key));

    tracker.push('{"a":{"b":1}');
    expect(sections).toEqual([]);
    tracker.push(",");
    expect(sections).toEqual(["a"]);
    tracker.push('"c":2');
    expect(sections).toEqual(["a"]);
    tracker.push("}");
    expect(sections).toEqual(["a", "c"]);
  });

  it("ignores whitespace and newlines around the tokens", () => {
    const json = ' \r\n\t {\n "a" \n : \n [1] \n , "b":{} \n }';

    expect(track(chunkString(json, 1))).toStrictEqual([
      ["a", [1]],
      ["b", {}],
    ]);
  });

  it("ignores everything after the top-level object closes", () => {
    expect(track(['{"a":1}', ',"b":2}', ' {"c":3}'])).toStrictEqual([["a", 1]]);
  });

  it("emits a repeated key only once", () => {
    expect(track(['{"a":1,"a":2,"b":3}'])).toStrictEqual([
      ["a", 1],
      ["b", 3],
    ]);
  });

  it("skips a section that is not valid JSON and carries on", () => {
    expect(track(['{"a":tru,"b":2}'])).toStrictEqual([["b", 2]]);
  });

  it("emits nothing for an empty object", () => {
    expect(track(["{ }"])).toEqual([]);
  });
});
