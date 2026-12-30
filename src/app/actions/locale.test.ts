import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@/i18n/locale";

import { setLocale } from "./locale";

const set = vi.fn();

vi.mock("next/headers", () => ({ cookies: async () => ({ set }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("setLocale", () => {
  it("stores the locale for a year and revalidates the layout", async () => {
    await setLocale("pt-BR");

    expect(set).toHaveBeenCalledWith("NEXT_LOCALE", "pt-BR", {
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("rejects a locale the app does not support", async () => {
    await expect(setLocale("fr" as Locale)).rejects.toThrow(
      "Unsupported locale",
    );
    expect(set).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
