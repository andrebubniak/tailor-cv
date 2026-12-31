import { describe, expect, it, vi } from "vitest";

const cookie = vi.hoisted(() => ({ value: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (cookie.value ? { value: cookie.value } : undefined),
  }),
  headers: async () => ({ get: () => "en-US,en;q=0.9" }),
}));
// getRequestConfig only hands the callback back; call it directly.
vi.mock("next-intl/server", () => ({
  getRequestConfig: <T>(callback: T) => callback,
}));

const { default: requestConfig } = await import("./request");

type Config = { locale: string; timeZone?: string; messages: object };
const run = requestConfig as unknown as () => Promise<Config>;

describe("i18n request config", () => {
  it("sets the server's time zone, so server and browser format dates alike", async () => {
    const config = await run();

    expect(config.timeZone).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    // A real IANA zone the formatter accepts.
    expect(() =>
      new Intl.DateTimeFormat("en", { timeZone: config.timeZone }).format(),
    ).not.toThrow();
  });

  it("keeps the locale from the cookie and loads its messages", async () => {
    cookie.value = "pt-BR";
    const config = await run();

    expect(config.locale).toBe("pt-BR");
    expect(config.messages).toHaveProperty("common");
  });
});
