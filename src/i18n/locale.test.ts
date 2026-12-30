import { describe, expect, it } from "vitest";

import { LOCALE_COOKIE, LOCALES, resolveLocale } from "./locale";

describe("locale constants", () => {
  it("supports English and Brazilian Portuguese", () => {
    expect(LOCALES).toEqual(["en", "pt-BR"]);
    expect(LOCALE_COOKIE).toBe("NEXT_LOCALE");
  });
});

describe("resolveLocale", () => {
  it("prefers a valid cookie over the browser language", () => {
    expect(resolveLocale("pt-BR", "en-US")).toBe("pt-BR");
    expect(resolveLocale("en", "pt-BR")).toBe("en");
  });

  it("maps any Portuguese to pt-BR", () => {
    expect(resolveLocale(undefined, "pt-PT,pt;q=0.9")).toBe("pt-BR");
    expect(resolveLocale(undefined, "PT")).toBe("pt-BR");
  });

  it("falls back to English for anything else", () => {
    expect(resolveLocale(undefined, "de-DE,en;q=0.5")).toBe("en");
    expect(resolveLocale(undefined, "")).toBe("en");
    expect(resolveLocale(undefined, null)).toBe("en");
  });

  it("decides by the most preferred language", () => {
    expect(resolveLocale(undefined, "en-US,en;q=0.9,pt;q=0.8")).toBe("en");
    expect(resolveLocale(undefined, "en;q=0.5, pt-BR")).toBe("pt-BR");
    expect(resolveLocale(undefined, "pt;q=0,de")).toBe("en");
  });

  it("ignores an invalid cookie", () => {
    expect(resolveLocale("fr", null)).toBe("en");
    expect(resolveLocale("fr", "pt-BR")).toBe("pt-BR");
  });
});
