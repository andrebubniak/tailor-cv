import { describe, expect, it } from "vitest";

import en from "./en.json";
import ptBR from "./pt-BR.json";

function flatten(node: object, prefix = ""): [string, unknown][] {
  return Object.entries(node).flatMap(([key, value]: [string, unknown]) =>
    typeof value === "object" && value !== null
      ? flatten(value, `${prefix}${key}.`)
      : [[`${prefix}${key}`, value]],
  );
}

const keys = (messages: object) =>
  flatten(messages)
    .map(([key]) => key)
    .sort();

describe("messages", () => {
  it("has the same keys in en and pt-BR", () => {
    expect(keys(ptBR)).toEqual(keys(en));
  });

  it.each([
    ["en", en],
    ["pt-BR", ptBR],
  ])("has no empty strings in %s", (_locale, messages) => {
    const empty = flatten(messages).filter(
      ([, value]) => typeof value !== "string" || value.trim() === "",
    );

    expect(empty).toEqual([]);
  });
});
