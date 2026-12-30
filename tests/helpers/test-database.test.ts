import { describe, expect, it } from "vitest";

import { assertTestDatabase } from "./test-database";

const url = (host: string, name: string, query = "") =>
  `postgresql://user:secret@${host}:5432/${name}${query}`;

describe("assertTestDatabase", () => {
  it("accepts a *_test database that differs from the app database", () => {
    expect(() =>
      assertTestDatabase(
        url("localhost", "tailor_cv_test"),
        url("localhost", "tailor_cv"),
      ),
    ).not.toThrow();
  });

  it("accepts a test database when no app database is set", () => {
    expect(() =>
      assertTestDatabase(url("localhost", "tailor_cv_test"), undefined),
    ).not.toThrow();
  });

  it.each([
    ["is not set", undefined],
    ["is not a URL", "not a url"],
    ["has no database name", "postgresql://user:secret@localhost:5432/"],
    ["does not end in _test", url("localhost", "tailor_cv")],
    ["names the app database on another host", url("127.0.0.1", "tailor_cv")],
    [
      "names the app database with query params",
      url("localhost", "tailor_cv", "?schema=public"),
    ],
  ])("refuses a test URL that %s", (_, testUrl) => {
    expect(() =>
      assertTestDatabase(testUrl, url("localhost", "tailor_cv")),
    ).toThrow(/DATABASE_URL_TEST/);
  });

  it("refuses a test database with the same name as the app database", () => {
    expect(() =>
      assertTestDatabase(
        url("127.0.0.1", "tailor_cv_test", "?sslmode=disable"),
        url("localhost", "tailor_cv_test"),
      ),
    ).toThrow(/DATABASE_URL_TEST/);
  });

  it("never puts a URL or password in the message", () => {
    let message = "";
    try {
      assertTestDatabase(
        url("localhost", "tailor_cv"),
        url("localhost", "tailor_cv"),
      );
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toMatch(/secret|postgresql:|localhost/);
  });
});
