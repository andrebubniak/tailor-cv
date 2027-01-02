import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ProfilesPage from "@/app/profiles/page";
import type { ProfileSummary } from "@/server/db/profiles";

import en from "../../../messages/en.json";
import ptBR from "../../../messages/pt-BR.json";
import jane from "../../../tests/fixtures/jane-example.profile.json";
import nurse from "../../../tests/fixtures/nurse.profile.json";
import { NewProfileCard } from "./new-profile-card";
import { ProfileCard } from "./profile-card";
import { ProfilesOverview } from "./profiles-overview";

const db = vi.hoisted(() => ({ list: vi.fn() }));
const server = vi.hoisted(() => ({ connection: vi.fn() }));

vi.mock("@/server/db/profiles", () => ({ list: db.list }));
vi.mock("next/server", () => ({ connection: server.connection }));

const NOW = new Date("2026-12-30T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

function summary(
  id: string,
  name: string,
  tagline: string,
  skills: { name: string }[],
  updatedAt: Date,
): ProfileSummary {
  return {
    id,
    name,
    tagline,
    skillNames: skills.map((skill) => skill.name),
    skillCount: skills.length,
    updatedAt,
  };
}

const frontend = summary(
  "p-frontend",
  "Frontend",
  "React · TypeScript · Next.js",
  jane.skills,
  new Date(NOW.getTime() - 2 * DAY),
);
const nursing = summary(
  "p-nursing",
  "Nursing",
  "Medical-surgical and emergency care",
  nurse.skills,
  new Date(NOW.getTime() - 3 * 60 * 60 * 1000),
);

function renderWithIntl(ui: ReactNode, locale: "en" | "pt-BR" = "en") {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "en" ? en : ptBR}
      timeZone="UTC"
    >
      {ui}
    </NextIntlClientProvider>,
  );
}

function cardLink(name: RegExp) {
  return screen.getByRole("link", { name });
}

describe("ProfileCard", () => {
  it("is one link to the profile, named after it", () => {
    renderWithIntl(
      <ul>
        <ProfileCard profile={frontend} now={NOW} />
      </ul>,
    );

    const link = cardLink(/Frontend/);
    expect(link).toHaveAttribute("href", "/profiles/p-frontend");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(within(link).queryAllByRole("button")).toEqual([]);
  });

  it("shows the name as a heading, then the tagline", () => {
    renderWithIntl(
      <ul>
        <ProfileCard profile={nursing} now={NOW} />
      </ul>,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Nursing" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Medical-surgical and emergency care"),
    ).toBeInTheDocument();
  });

  it("shows the first 3 skills as tags, the third only from md up", () => {
    renderWithIntl(
      <ul>
        <ProfileCard profile={frontend} now={NOW} />
      </ul>,
    );

    const tags = within(screen.getByRole("list", { name: "Skills" }));
    const items = tags.getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "React",
      "TypeScript",
      "Next.js",
    ]);
    expect(items[0]).not.toHaveClass("hidden");
    expect(items[1]).not.toHaveClass("hidden");
    expect(items[2]).toHaveClass("hidden", "md:inline-flex");
    expect(screen.queryByText("NestJS")).toBeNull();
    // Tags are labels, not links.
    expect(tags.queryAllByRole("link")).toEqual([]);
  });

  it("shows the skill count and how long ago it was updated", () => {
    renderWithIntl(
      <ul>
        <ProfileCard profile={frontend} now={NOW} />
      </ul>,
    );

    expect(
      screen.getByText("8 skills · updated 2 days ago"),
    ).toBeInTheDocument();
  });

  it("uses the singular for one skill and hours for a same-day update", () => {
    renderWithIntl(
      <ul>
        <ProfileCard
          profile={{
            ...nursing,
            skillNames: ["Triage"],
            skillCount: 1,
          }}
          now={NOW}
        />
      </ul>,
    );

    expect(screen.getByText("1 skill · updated 3 hours ago")).toBeVisible();
  });

  it("has no tag row when the profile has no skills", () => {
    renderWithIntl(
      <ul>
        <ProfileCard
          profile={{ ...nursing, skillNames: [], skillCount: 0 }}
          now={NOW}
        />
      </ul>,
    );

    expect(screen.queryByRole("list", { name: "Skills" })).toBeNull();
    expect(screen.getByText("0 skills · updated 3 hours ago")).toBeVisible();
  });

  it.each(["Electrocardiography", "Eletrocardiograma"])(
    "lets a long one-word skill (%s) wrap inside the card",
    (skill) => {
      renderWithIntl(
        <ul>
          <ProfileCard
            profile={{ ...nursing, skillNames: [skill], skillCount: 1 }}
            now={NOW}
          />
        </ul>,
      );

      const tag = within(
        screen.getByRole("list", { name: "Skills" }),
      ).getByRole("listitem");
      expect(tag).toHaveTextContent(skill);
      expect(tag).toHaveClass("wrap-anywhere", "max-w-full");
    },
  );

  it("translates counts and relative time in pt-BR", () => {
    renderWithIntl(
      <ul>
        <ProfileCard profile={frontend} now={NOW} />
        <ProfileCard
          profile={{ ...nursing, skillNames: ["Triagem"], skillCount: 1 }}
          now={NOW}
        />
      </ul>,
      "pt-BR",
    );

    expect(
      screen.getByText("8 habilidades · atualizado há 2 dias"),
    ).toBeVisible();
    expect(
      screen.getByText("1 habilidade · atualizado há 3 horas"),
    ).toBeVisible();
    expect(screen.getAllByRole("list", { name: "Habilidades" })).toHaveLength(
      2,
    );
  });
});

describe("NewProfileCard", () => {
  it("is one link to the new-profile flow", () => {
    renderWithIntl(
      <ul>
        <NewProfileCard />
      </ul>,
    );

    const link = screen.getByRole("link", {
      name: /New profile.*Start from your CV/,
    });
    expect(link).toHaveAttribute("href", "/profiles/new");
    expect(within(link).getByText("New profile")).toBeVisible();
  });
});

describe("ProfilesOverview", () => {
  it("has one h1 and a plural-aware subtitle without a limit", () => {
    renderWithIntl(
      <ProfilesOverview profiles={[frontend, nursing]} now={NOW} />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Profiles" }),
    ).toBeVisible();
    expect(
      screen.getByText("2 profiles. Each one is a version of your CV."),
    ).toBeVisible();
    expect(screen.queryByText(/of 10/)).toBeNull();
  });

  it("uses the singular for one profile", () => {
    renderWithIntl(<ProfilesOverview profiles={[nursing]} now={NOW} />);

    expect(
      screen.getByText("1 profile. Each one is a version of your CV."),
    ).toBeVisible();
  });

  it("is a 2 / 3 / 5 column list with the New profile card first, then the profiles in order", () => {
    renderWithIntl(
      <ProfilesOverview profiles={[frontend, nursing]} now={NOW} />,
    );

    const grid = screen.getByRole("list", { name: "Profiles" });
    expect(grid.tagName).toBe("UL");
    expect(grid).toHaveClass("grid-cols-2", "md:grid-cols-3", "lg:grid-cols-5");
    expect(grid).not.toHaveClass("md:grid-cols-5");

    const links = within(grid)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    expect(links).toEqual([
      "/profiles/new",
      "/profiles/p-frontend",
      "/profiles/p-nursing",
    ]);
    // One link per card, so nothing interactive is nested.
    expect(
      within(grid)
        .getAllByRole("listitem")
        .filter((item) => item.parentElement === grid),
    ).toHaveLength(3);
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Frontend", "Nursing"]);
  });

  it("shows only the New profile card when there are no profiles", () => {
    renderWithIntl(<ProfilesOverview profiles={[]} now={NOW} />);

    expect(
      screen.getByText("0 profiles. Each one is a version of your CV."),
    ).toBeVisible();
    const grid = screen.getByRole("list", { name: "Profiles" });
    expect(within(grid).getAllByRole("link")).toHaveLength(1);
    expect(within(grid).getByRole("link")).toHaveAttribute(
      "href",
      "/profiles/new",
    );
  });

  it("translates the page in pt-BR", () => {
    renderWithIntl(
      <ProfilesOverview profiles={[frontend, nursing]} now={NOW} />,
      "pt-BR",
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Perfis" }),
    ).toBeVisible();
    expect(
      screen.getByText("2 perfis. Cada um é uma versão do seu CV."),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: /Novo perfil.*Comece pelo seu CV/ }),
    ).toBeVisible();
  });

  it("uses the singular and zero forms in pt-BR", () => {
    const { unmount } = renderWithIntl(
      <ProfilesOverview profiles={[nursing]} now={NOW} />,
      "pt-BR",
    );
    expect(
      screen.getByText("1 perfil. Cada um é uma versão do seu CV."),
    ).toBeVisible();
    unmount();

    renderWithIntl(<ProfilesOverview profiles={[]} now={NOW} />, "pt-BR");
    expect(
      screen.getByText("0 perfis. Cada um é uma versão do seu CV."),
    ).toBeVisible();
  });
});

describe("Profiles page", () => {
  // The page reads the clock; pin it so its dates render the same every year.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits for a request, then lists the profiles from the database", async () => {
    db.list.mockResolvedValue([nursing, frontend]);

    renderWithIntl(await ProfilesPage());

    expect(server.connection).toHaveBeenCalledOnce();
    expect(db.list).toHaveBeenCalledOnce();
    expect(server.connection.mock.invocationCallOrder[0]!).toBeLessThan(
      db.list.mock.invocationCallOrder[0]!,
    );
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Nursing", "Frontend"]);
  });
});
