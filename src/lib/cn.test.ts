import { expect, test } from "vitest";
import { cn } from "./cn";

test("joins the truthy parts with a space", () => {
  expect(cn("a", false && "b", undefined, "c")).toBe("a c");
});
