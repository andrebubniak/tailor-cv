import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { AppError } from "@/core/errors";

import { mapAiError, toAppError } from "./errors";

const headers = new Headers();

describe("mapAiError", () => {
  it.each([
    [
      "AuthenticationError",
      new Anthropic.AuthenticationError(
        401,
        undefined,
        "invalid x-api-key",
        headers,
      ),
      "api_key_invalid",
    ],
    [
      "RateLimitError",
      new Anthropic.RateLimitError(429, undefined, "rate limited", headers),
      "rate_limited",
    ],
    [
      "APIConnectionError",
      new Anthropic.APIConnectionError({ message: "fetch failed" }),
      "connection",
    ],
    [
      "APIConnectionTimeoutError",
      new Anthropic.APIConnectionTimeoutError(),
      "connection",
    ],
    [
      "InternalServerError",
      new Anthropic.InternalServerError(500, undefined, "boom", headers),
      "unknown",
    ],
    [
      "OverloadedError",
      new Anthropic.OverloadedError(529, undefined, "overloaded", headers),
      "unknown",
    ],
    [
      "BadRequestError",
      new Anthropic.BadRequestError(400, undefined, "bad", headers),
      "unknown",
    ],
    ["APIUserAbortError", new Anthropic.APIUserAbortError(), "unknown"],
    ["a plain Error", new Error("something"), "unknown"],
    ["a non-error value", "oops", "unknown"],
  ])("maps %s", (_name, error, code) => {
    expect(mapAiError(error)).toBe(code);
  });

  it("keeps the code of an AppError", () => {
    expect(mapAiError(new AppError("cut_off"))).toBe("cut_off");
    expect(mapAiError(new AppError("api_key_missing"))).toBe("api_key_missing");
  });
});

describe("toAppError", () => {
  it("returns an AppError unchanged", () => {
    const error = new AppError("refused");
    expect(toAppError(error)).toBe(error);
  });

  it("wraps other errors without their raw text", () => {
    const error = toAppError(
      new Anthropic.AuthenticationError(
        401,
        undefined,
        "secret detail",
        headers,
      ),
    );
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe("api_key_invalid");
    expect(error.message).not.toContain("secret detail");
    expect(error.details).toBeUndefined();
  });
});
