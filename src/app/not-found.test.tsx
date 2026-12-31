import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import ptBR from "../../messages/pt-BR.json";
import NotFound from "./not-found";

function renderIn(locale: "en" | "pt-BR") {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "en" ? en : ptBR}
      timeZone="UTC"
    >
      <NotFound />
    </NextIntlClientProvider>,
  );
}

describe("Not found page", () => {
  it("says the page was not found and links back to Profiles", () => {
    renderIn("en");

    expect(
      screen.getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "This page doesn’t exist, or what it showed was deleted.",
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Go to Profiles" }),
    ).toHaveAttribute("href", "/profiles");
  });

  it("is translated into Portuguese", () => {
    renderIn("pt-BR");

    expect(
      screen.getByRole("heading", { level: 1, name: "Página não encontrada" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Ir para Perfis" }),
    ).toHaveAttribute("href", "/profiles");
  });
});
