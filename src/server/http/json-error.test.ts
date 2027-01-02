import { afterEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/core/errors";

import { errorResponse, jsonError } from "./json-error";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("jsonError", () => {
  it.each([
    ["invalid_input", 400],
    ["not_found", 404],
    ["profile_missing", 404],
    ["profile_changed", 409],
    ["unknown", 500],
  ] as const)("answers %s with status %i", async (code, status) => {
    const response = jsonError(code);
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: code });
  });
});

describe("errorResponse", () => {
  it("answers an AppError with its code and logs nothing", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = errorResponse(new AppError("not_found"), "the CV PDF");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
    expect(log).not.toHaveBeenCalled();
  });

  it("answers anything else with unknown and logs only the error's name", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new TypeError("Maria Example, Registered Nurse");
    const response = errorResponse(error, "the CV PDF");
    expect(response.status).toBe(500);
    const body = await response.text();
    expect(body).not.toContain("Maria");
    expect(JSON.parse(body)).toEqual({ error: "unknown" });
    expect(log.mock.calls).toEqual([
      ["Unexpected error in the CV PDF (TypeError)"],
    ]);
  });

  it("logs the type of a thrown value that is not an Error", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    errorResponse({ profile: "Maria Example" }, "the CV PDF");
    expect(log.mock.calls).toEqual([
      ["Unexpected error in the CV PDF (object)"],
    ]);
  });
});
