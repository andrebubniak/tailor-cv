import { describe, expect, it } from "vitest";

import { EXTRACTION_REQUEST, EXTRACTION_SYSTEM } from "./prompts";

describe("extraction prompt", () => {
  it.each([
    ["copy facts as written", /copy (every )?fact.* as (it is )?written/i],
    ["keep the CV's own language", /CV's own language/i],
    ["never improve, infer or invent", /never improve, infer or invent/i],
    ["unknown text → empty string", /unknown.*""/i],
    ["unknown lists → empty array", /\[\]/],
    ["dates as YYYY-MM", /YYYY-MM/],
    ["current only when the CV says so", /"current": true.*only when/i],
    ["no end date and not ongoing", /"current": false.*"end": ""/i],
    ["unknown start", /start.*unknown.*""|unknown start.*""/i],
    ["tagline length", /tagline.*60 characters/i],
    ["tagline names the role or area", /main role or area of expertise/i],
    ["keep proper names exactly", /proper names.*exactly as written/i],
    ["any profession", /any profession/i],
    ["roles in the CV's order", /in the order the CV lists them/i],
  ])("says: %s", (_rule, pattern) => {
    expect(EXTRACTION_SYSTEM).toMatch(pattern);
  });

  it("assumes no particular field", () => {
    for (const text of [EXTRACTION_SYSTEM, EXTRACTION_REQUEST]) {
      expect(text).not.toMatch(
        /\b(stack|developer|programming|software|framework|coding)\b/i,
      );
    }
  });
});
