import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { notFound, unstable_rethrow } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteCv } from "@/app/actions/cvs";
import CvDetailPage from "@/app/cvs/[id]/page";
import CvsPage from "@/app/cvs/page";
import type { CvSummary, StoredCv } from "@/server/db/cvs";

import en from "../../../messages/en.json";
import ptBR from "../../../messages/pt-BR.json";
import {
  jane,
  janeResult,
  JOB_DESCRIPTION,
  nurse,
  nurseResult,
  snapshotOf,
} from "../../../tests/helpers/cv-result";
import { CvCard } from "./cv-card";
import { CvDetail } from "./cv-detail";
import { CvsOverview } from "./cvs-overview";

const db = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn() }));
const server = vi.hoisted(() => ({ connection: vi.fn() }));

vi.mock("@/server/db/cvs", () => ({ list: db.list, get: db.get }));
vi.mock("next/server", () => ({ connection: server.connection }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  unstable_rethrow: vi.fn(),
  notFound: vi.fn((): never => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@/app/actions/cvs", () => ({ saveCv: vi.fn(), deleteCv: vi.fn() }));
const remove = vi.mocked(deleteCv);

const NOW = new Date("2026-12-31T12:00:00Z");
const JANE_CV_ID = "5b2f0f6e-3c1d-4e8a-9b7c-2d4e6f8a0b1c";
const NURSE_CV_ID = "7c3e1a2b-4d5f-4a6b-8c7d-9e0f1a2b3c4d";

const janeCv: CvSummary = {
  id: JANE_CV_ID,
  jobTitle: "Frontend Developer",
  company: "Acme Labs",
  location: "Remote · EU",
  atsScore: 86,
  profileName: "Frontend",
  createdAt: new Date("2026-10-30T12:00:00Z"),
};
// The job description named no company or location.
const nurseCv: CvSummary = {
  id: NURSE_CV_ID,
  jobTitle: "Registered Nurse, Medical-Surgical",
  company: null,
  location: null,
  atsScore: 64,
  profileName: "Nursing",
  createdAt: new Date("2026-12-02T08:00:00Z"),
};

function stored(): StoredCv {
  const snapshot = snapshotOf(nurseResult(), nurse());
  return {
    ...nurseCv,
    company: snapshot.generation.job.company,
    location: snapshot.generation.job.location,
    // Its profile was deleted after saving.
    profileId: null,
    jobDescription: JOB_DESCRIPTION,
    language: "en",
    snapshot,
  };
}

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

const renderCard = (cv: CvSummary, locale: "en" | "pt-BR" = "en") =>
  renderWithIntl(
    <ul>
      <CvCard cv={cv} now={NOW} />
    </ul>,
    locale,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CvCard", () => {
  it("is one link to the saved CV, named by what it shows", () => {
    renderCard(janeCv);

    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", `/cvs/${JANE_CV_ID}`);
    expect(link).toHaveAccessibleName(
      "86 ATS · Strong Frontend Developer Acme Labs · Remote · EU Frontend profile · Oct 30",
    );
    expect(within(link).queryAllByRole("button")).toEqual([]);
  });

  it("shows the ATS badge, the job title as a heading, the job and the profile lines", () => {
    renderCard(janeCv);

    expect(screen.getByText("86 ATS · Strong")).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 2, name: "Frontend Developer" }),
    ).toBeVisible();
    expect(screen.getByText("Acme Labs · Remote · EU")).toBeVisible();
    expect(screen.getByText("Frontend profile · Oct 30")).toBeVisible();
  });

  it("says when the job description stated no company or location", () => {
    renderCard(nurseCv);

    expect(
      screen.getByText("Company not stated · Location not stated"),
    ).toBeVisible();
    expect(screen.getByText("64 ATS · Needs work")).toBeVisible();
    expect(screen.getByText("Nursing profile · Dec 2")).toBeVisible();
  });

  it("treats a blank company or location as not stated", () => {
    renderCard({ ...janeCv, company: " ", location: "" });

    expect(
      screen.getByText("Company not stated · Location not stated"),
    ).toBeVisible();
  });

  it("adds the year to a date from another year", () => {
    renderCard({ ...janeCv, createdAt: new Date("2025-12-30T12:00:00Z") });

    expect(screen.getByText("Frontend profile · Dec 30, 2025")).toBeVisible();
  });

  it("dates by the configured time zone, not the machine's", () => {
    // 01:30 UTC on Jan 1 is still Dec 31 in São Paulo (UTC-3): no year.
    render(
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="America/Sao_Paulo"
      >
        <ul>
          <CvCard
            cv={{ ...janeCv, createdAt: new Date("2027-01-01T01:30:00Z") }}
            now={new Date("2027-01-01T01:45:00Z")}
          />
        </ul>
      </NextIntlClientProvider>,
    );

    expect(screen.getByText("Frontend profile · Dec 31")).toBeVisible();
  });

  it("lets a long job title wrap inside the card", () => {
    const title = "Enfermeiro(a)AssistencialDeUnidadeDeTerapiaIntensivaAdulto";
    renderCard({ ...nurseCv, jobTitle: title });

    expect(screen.getByRole("heading", { level: 2, name: title })).toHaveClass(
      "wrap-anywhere",
    );
  });

  it("is translated into Portuguese, with the locale's date", () => {
    renderCard(nurseCv, "pt-BR");

    expect(
      screen.getByText("Empresa não informada · Local não informado"),
    ).toBeVisible();
    expect(screen.getByText("64 ATS · Precisa melhorar")).toBeVisible();
    expect(screen.getByText("Perfil Nursing · 2 de dez.")).toBeVisible();
  });
});

describe("CvsOverview", () => {
  it("has one h1, a plural-aware subtitle and a New CV button", () => {
    renderWithIntl(<CvsOverview cvs={[janeCv, nurseCv]} now={NOW} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "My CVs" }),
    ).toBeVisible();
    expect(screen.getByText("2 tailored CVs")).toBeVisible();
    expect(screen.getByRole("link", { name: "New CV" })).toHaveAttribute(
      "href",
      "/cvs/new",
    );
  });

  it("uses the singular for one CV", () => {
    renderWithIntl(<CvsOverview cvs={[nurseCv]} now={NOW} />);

    expect(screen.getByText("1 tailored CV")).toBeVisible();
  });

  it("is a 2 / 3 / 5 column list of the CVs in the order given", () => {
    renderWithIntl(<CvsOverview cvs={[nurseCv, janeCv]} now={NOW} />);

    const grid = screen.getByRole("list", { name: "My CVs" });
    expect(grid.tagName).toBe("UL");
    expect(grid).toHaveClass("grid-cols-2", "md:grid-cols-3", "lg:grid-cols-5");
    expect(
      within(grid)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual([`/cvs/${NURSE_CV_ID}`, `/cvs/${JANE_CV_ID}`]);
  });

  it("shows an empty state with a link to New CV when nothing is saved", () => {
    renderWithIntl(<CvsOverview cvs={[]} now={NOW} />);

    expect(screen.getByText("0 tailored CVs")).toBeVisible();
    expect(screen.queryByRole("list", { name: "My CVs" })).toBeNull();
    const heading = screen.getByRole("heading", {
      level: 2,
      name: "No saved CVs yet",
    });
    expect(heading).toBeVisible();
    // The empty state is the card that holds its heading.
    const emptyState = heading.parentElement!;
    expect(
      within(emptyState).getByText(
        "Tailor a CV to a job, then save it to find it here.",
      ),
    ).toBeVisible();
    expect(
      within(emptyState).getByRole("link", { name: "New CV" }),
    ).toHaveAttribute("href", "/cvs/new");
  });

  it("is translated into Portuguese, with the zero form", () => {
    const { unmount } = renderWithIntl(
      <CvsOverview cvs={[janeCv]} now={NOW} />,
      "pt-BR",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Meus CVs" }),
    ).toBeVisible();
    expect(screen.getByText("1 CV adaptado")).toBeVisible();
    expect(screen.getByRole("link", { name: "Novo CV" })).toBeVisible();
    unmount();

    renderWithIntl(<CvsOverview cvs={[]} now={NOW} />, "pt-BR");
    expect(screen.getByText("0 CVs adaptados")).toBeVisible();
    expect(screen.getByText("Nenhum CV salvo ainda")).toBeVisible();
  });
});

describe("My CVs page", () => {
  // The pages read the clock; pin it so the dates render the same every year.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits for a request, then lists the CVs from the database in its order", async () => {
    db.list.mockResolvedValue([nurseCv, janeCv]);

    renderWithIntl(await CvsPage());

    expect(server.connection).toHaveBeenCalledOnce();
    expect(db.list).toHaveBeenCalledOnce();
    expect(server.connection.mock.invocationCallOrder[0]!).toBeLessThan(
      db.list.mock.invocationCallOrder[0]!,
    );
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Registered Nurse, Medical-Surgical", "Frontend Developer"]);
  });
});

describe("CV detail page", () => {
  // The pages read the clock; pin it so the dates render the same every year.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const page = (id: string) =>
    CvDetailPage({ params: Promise.resolve({ id }) });

  it("renders the saved CV from its snapshot, with no Save, even with its profile gone", async () => {
    db.get.mockResolvedValue(stored());

    renderWithIntl(await page(NURSE_CV_ID));

    expect(db.get).toHaveBeenCalledWith(NURSE_CV_ID);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Registered Nurse, Medical-Surgical · Riverside Example Medical Center",
      }),
    ).toBeVisible();
    expect(
      screen.getByText("Springfield · Profile: Nursing · Created Dec 2"),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Delete CV" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Save to My CVs" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Edit job details" }),
    ).toBeNull();
  });

  it("downloads the PDF from the saved CV's route", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(
      async () => new Response(new Blob(["%PDF"]), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: vi.fn(() => "blob:saved"),
        revokeObjectURL: vi.fn(),
      }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    db.get.mockResolvedValue(stored());
    renderWithIntl(await page(NURSE_CV_ID));

    await user.click(screen.getByRole("button", { name: "Download PDF" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock.mock.calls[0]).toEqual([
      `/api/cvs/${NURSE_CV_ID}/pdf`,
      { method: "GET" },
    ]);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("is not found for an unknown id", async () => {
    db.get.mockResolvedValue(null);

    await expect(page(JANE_CV_ID)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledOnce();
  });

  it.each(["not-a-uuid", "1", "../profiles"])(
    "is not found, without asking the database, for an id that is not a UUID (%s)",
    async (id) => {
      await expect(page(id)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(db.get).not.toHaveBeenCalled();
    },
  );
});

describe("CvDetail: Delete CV", () => {
  const renderDetail = (locale: "en" | "pt-BR" = "en") =>
    renderWithIntl(
      <CvDetail
        cvId={JANE_CV_ID}
        snapshot={snapshotOf(janeResult(), jane())}
        createdAt={janeCv.createdAt}
        now={NOW}
      />,
      locale,
    );

  it("asks first, naming the CV and saying the profile stays", async () => {
    const user = userEvent.setup();
    renderDetail();

    await user.click(screen.getByRole("button", { name: "Delete CV" }));

    const dialog = screen.getByRole("dialog", {
      name: "Delete “Frontend Developer · Acme Labs”?",
    });
    expect(dialog).toHaveAccessibleDescription(
      "This saved CV will be deleted. Your profile is not affected.",
    );
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(remove).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete CV" })).toHaveFocus();
  });

  it("deletes on confirm, once, and lets Next handle the redirect", async () => {
    const user = userEvent.setup();
    const redirectError = new Error("NEXT_REDIRECT");
    let reject: (error: unknown) => void = () => {};
    remove.mockReturnValue(
      new Promise<void>((_resolve, rejectWith) => {
        reject = rejectWith;
      }),
    );
    renderDetail();

    await user.click(screen.getByRole("button", { name: "Delete CV" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );

    expect(remove).toHaveBeenCalledExactlyOnceWith(JANE_CV_ID);
    expect(screen.getByRole("button", { name: "Delete CV" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Deleting…");

    await act(async () => {
      reject(redirectError);
    });
    // The real unstable_rethrow throws a redirect on for Next to follow.
    expect(unstable_rethrow).toHaveBeenCalledExactlyOnceWith(redirectError);
  });

  it("shows an error and allows a retry when the delete fails", async () => {
    const user = userEvent.setup();
    remove.mockRejectedValueOnce(new Error("deleteCv failed"));
    renderDetail();

    await user.click(screen.getByRole("button", { name: "Delete CV" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      en.errors.unknown,
    );
    expect(screen.getByRole("button", { name: "Delete CV" })).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("returns focus to the re-enabled Delete CV button when the delete fails", async () => {
    const user = userEvent.setup();
    remove.mockRejectedValueOnce(new Error("deleteCv failed"));
    renderDetail();

    await user.click(screen.getByRole("button", { name: "Delete CV" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );

    await screen.findByRole("alert");
    const trigger = screen.getByRole("button", { name: "Delete CV" });
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(trigger).toBeEnabled();
  });

  it("leaves focus where the user moved it while the delete was pending", async () => {
    const user = userEvent.setup();
    let reject: (error: unknown) => void = () => {};
    remove.mockReturnValueOnce(
      new Promise<void>((_resolve, rejectWith) => {
        reject = rejectWith;
      }),
    );
    renderDetail();

    await user.click(screen.getByRole("button", { name: "Delete CV" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete",
      }),
    );
    const download = screen.getByRole("button", { name: "Download PDF" });
    act(() => download.focus());

    await act(async () => {
      reject(new Error("deleteCv failed"));
    });

    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "Delete CV" })).toBeEnabled();
    expect(download).toHaveFocus();
  });

  it("is translated into Portuguese", async () => {
    const user = userEvent.setup();
    renderDetail("pt-BR");

    await user.click(screen.getByRole("button", { name: "Excluir CV" }));

    const dialog = screen.getByRole("dialog", {
      name: "Excluir “Frontend Developer · Acme Labs”?",
    });
    expect(dialog).toHaveAccessibleDescription(
      "Este CV salvo será excluído. Seu perfil não será afetado.",
    );
    expect(
      screen.getByText(/Perfil: Frontend · Criado em 30 de out\.$/),
    ).toBeVisible();
  });
});
