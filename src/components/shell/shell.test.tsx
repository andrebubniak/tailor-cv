import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/app/actions/locale";

import messages from "../../../messages/en.json";
import { AppHeader } from "./app-header";
import { BottomTabs } from "./bottom-tabs";
import { Logo } from "./logo";

const navigation = vi.hoisted(() => ({ pathname: "/cvs", refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ refresh: navigation.refresh }),
}));
vi.mock("@/app/actions/locale", () => ({ setLocale: vi.fn() }));

function renderWithIntl(ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

function currentLinks() {
  return screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);
}

beforeEach(() => {
  navigation.pathname = "/cvs";
  vi.clearAllMocks();
});

describe("Logo", () => {
  it("links to the profiles page with an accessible name", () => {
    renderWithIntl(<Logo />);

    const link = screen.getByRole("link", { name: "TailorCV home" });
    expect(link).toHaveAttribute("href", "/profiles");
  });

  it("colours the two halves of the wordmark", () => {
    renderWithIntl(<Logo />);

    expect(screen.getByText("Tailor")).toHaveClass("text-ink");
    expect(screen.getByText("CV")).toHaveClass("text-primary");
  });

  it("has a white variant for primary backgrounds", () => {
    renderWithIntl(<Logo onPrimary />);

    expect(screen.getByText("Tailor")).toHaveClass("text-on-primary");
    expect(screen.getByText("CV")).toHaveClass("text-on-primary");
  });
});

describe.each([
  ["AppHeader", AppHeader],
  ["BottomTabs", BottomTabs],
])("%s navigation", (_name, Component) => {
  it("links to the three sections", () => {
    renderWithIntl(<Component />);

    const nav = within(screen.getByRole("navigation", { name: "Main" }));
    for (const [name, href] of [
      ["Profiles", "/profiles"],
      ["New CV", "/cvs/new"],
      ["My CVs", "/cvs"],
    ]) {
      expect(nav.getByRole("link", { name })).toHaveAttribute("href", href);
    }
  });

  it.each([
    ["/profiles", ["Profiles"]],
    ["/profiles/abc/edit", ["Profiles"]],
    ["/cvs/new", ["New CV"]],
    ["/cvs", ["My CVs"]],
    ["/cvs/abc", ["My CVs"]],
    ["/", []],
    ["/profiles-archive", []],
  ])("marks the current section on %s", (pathname, expected) => {
    navigation.pathname = pathname;
    renderWithIntl(<Component />);

    expect(currentLinks()).toEqual(expected);
  });
});

describe("language select", () => {
  it("offers both languages with the current one selected", () => {
    renderWithIntl(<AppHeader />);

    const select = screen.getByRole("combobox", { name: "Language" });
    expect(select).toHaveValue("en");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["English", "Português (Brasil)"]);
  });

  it("saves the chosen language and refreshes the page", async () => {
    renderWithIntl(<AppHeader />);

    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Language" }),
      "pt-BR",
    );

    expect(setLocale).toHaveBeenCalledWith("pt-BR");
    await vi.waitFor(() => expect(navigation.refresh).toHaveBeenCalled());
  });
});

describe("AppHeader", () => {
  it("has no avatar", () => {
    const { container } = renderWithIntl(<AppHeader />);

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    // The design had initials in a circle; "CV" from the wordmark is the only two-letter text.
    expect(
      screen.getAllByText(/^[A-Z]{2}$/).map((el) => el.textContent),
    ).toEqual(["CV"]);
  });
});
