import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/core/contrast";

const globalsCss = readFileSync(
  join(process.cwd(), "src/app/globals.css"),
  "utf8",
);
const themeBlock = /@theme\s*\{([^}]*)\}/.exec(globalsCss)?.[1] ?? "";
const colors = new Map(
  Array.from(
    themeBlock.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6})\s*;/gi),
    (match) => [match[1], match[2]],
  ),
);

function color(name: string): string {
  const hex = colors.get(name);
  if (!hex) throw new Error(`--color-${name} is missing from @theme`);
  return hex;
}

const TEXT_PAIRS: [string, string][] = [
  ...["ink", "ink-muted", "primary"].flatMap((fg) =>
    ["surface", "background", "primary-subtle"].map((bg): [string, string] => [
      fg,
      bg,
    ]),
  ),
  ["on-primary", "primary"],
  ["on-primary", "danger"],
  ["secondary", "secondary-subtle"],
  ["secondary", "surface"],
  ["success", "success-subtle"],
  ["warning", "warning-subtle"],
  ["danger", "danger-subtle"],
  ["danger", "surface"],
  ["ink", "secondary-subtle"],
];

const BORDER_PAIRS: [string, string][] = [
  ["border", "surface"],
  ["border", "background"],
];

describe("contrastRatio", () => {
  it("computes the WCAG 2 contrast ratio", () => {
    expect(contrastRatio("#1A161C", "#FFFFFF")).toBeCloseTo(17.87, 1);
    expect(contrastRatio("#827A87", "#F8F7F9")).toBeCloseTo(3.87, 1);
  });

  it("does not depend on the order of the colors", () => {
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
  });

  it("rejects anything that is not a #RRGGBB color", () => {
    expect(() => contrastRatio("#FFF", "#000000")).toThrow("#FFF");
  });
});

describe("design tokens in globals.css", () => {
  it.each(TEXT_PAIRS)("text %s on %s is at least 7:1", (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(7);
  });

  it.each(BORDER_PAIRS)("control %s on %s is at least 3:1", (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(3);
  });
});
