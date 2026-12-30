import { afterEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/core/errors";
import { getEnv, requireAnthropicKey, resetEnvCache } from "@/server/env";

const DB = "postgresql://user:secret@localhost:5432/example";

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("getEnv", () => {
  it("throws naming DATABASE_URL when it is missing", () => {
    vi.stubEnv("DATABASE_URL", undefined);
    expect(() => getEnv()).toThrow(/DATABASE_URL/);
  });

  it("names DATABASE_URL when it is not a PostgreSQL URL, without its value", () => {
    vi.stubEnv("DATABASE_URL", "mysql://user:hunter2@localhost/db");
    expect(() => getEnv()).toThrow(/DATABASE_URL/);
    expect(() => getEnv()).not.toThrow(/hunter2/);
  });

  it("reads the variables and keeps them until the cache is reset", () => {
    vi.stubEnv("DATABASE_URL", DB);
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    expect(getEnv()).toEqual({
      DATABASE_URL: DB,
      ANTHROPIC_API_KEY: "sk-ant-test",
    });

    vi.stubEnv("DATABASE_URL", undefined);
    expect(getEnv().DATABASE_URL).toBe(DB);

    resetEnvCache();
    expect(() => getEnv()).toThrow(/DATABASE_URL/);
  });

  it("parses an injected source without touching the cache", () => {
    vi.stubEnv("DATABASE_URL", undefined);
    expect(getEnv({ DATABASE_URL: DB })).toEqual({ DATABASE_URL: DB });
    expect(() => getEnv()).toThrow(/DATABASE_URL/);
  });
});

describe("requireAnthropicKey", () => {
  it.each([
    ["missing", undefined],
    ["empty", ""],
  ])("throws api_key_missing when the key is %s", (_, key) => {
    vi.stubEnv("DATABASE_URL", DB);
    vi.stubEnv("ANTHROPIC_API_KEY", key);
    let error: unknown;
    try {
      requireAnthropicKey();
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("api_key_missing");
  });

  it("returns the key when it is set", () => {
    vi.stubEnv("DATABASE_URL", DB);
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    expect(requireAnthropicKey()).toBe("sk-ant-test");
  });
});
