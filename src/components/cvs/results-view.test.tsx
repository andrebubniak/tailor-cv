import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { saveCv, type SaveCvResult } from "@/app/actions/cvs";
import type { GenerateResult } from "@/core/schemas/stream";

import en from "../../../messages/en.json";
import ptBR from "../../../messages/pt-BR.json";
import {
  JANE_PROFILE_ID,
  JOB_DESCRIPTION,
  jane,
  janeResult,
  nurse,
  nurseResult,
  snapshotOf,
} from "../../../tests/helpers/cv-result";
import { REWRITTEN_CLASS } from "./cv-preview";
import { ResultsView } from "./results-view";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  unstable_rethrow: vi.fn(),
}));
vi.mock("@/app/actions/cvs", () => ({ saveCv: vi.fn() }));
const save = vi.mocked(saveCv);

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

/** Jane's result with the design's score: 86, 22 of 26 keywords. */
function scored(): GenerateResult {
  const result = janeResult();
  return {
    ...result,
    ats: {
      total: 86,
      label: "strong",
      keywords: {
        score: 81,
        matched: 22,
        total: 26,
        missing: ["GraphQL", "AWS"],
      },
      sections: { score: 80, missing: ["education"] },
      format: { score: 100, failed: [] },
    },
  };
}

const renderUnsaved = (result: GenerateResult = scored()) =>
  renderWithIntl(
    <ResultsView
      snapshot={snapshotOf(result, jane())}
      mode="unsaved"
      profileId={result.profileId}
      jobDescription={result.jobDescription}
    />,
  );

const region = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  save.mockReset();
  push.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ResultsView", () => {
  it("titles the page with the job and shows location and profile", () => {
    renderUnsaved();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Frontend Developer · Acme Labs",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Remote · EU · Profile: Frontend"),
    ).toBeInTheDocument();
  });

  it("shows the ATS score with its label and four breakdown rows", () => {
    renderUnsaved();
    const card = region(en.results.ats.title);

    expect(within(card).getByText("86 / 100 · Strong match")).toBeVisible();
    const rows = within(card).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row.querySelector("svg")).not.toBeNull();
      expect(row.textContent?.trim()).not.toBe("");
    }
    expect(rows[0]).toHaveTextContent("22 of 26 job keywords found");
    expect(rows[1]).toHaveTextContent("Missing: Education");
    expect(rows[2]).toHaveTextContent("Single column, no tables or images");
    expect(rows[3]).toHaveTextContent("Missing keywords: GraphQL, AWS");
  });

  it("names a failed format rule and an empty keyword list", () => {
    const result = scored();
    renderUnsaved({
      ...result,
      ats: {
        ...result.ats,
        total: 60,
        label: "needs_work",
        keywords: { score: 100, matched: 0, total: 0, missing: [] },
        sections: { score: 100, missing: [] },
        format: { score: 80, failed: ["wordCount"] },
      },
    });
    const card = region(en.results.ats.title);

    expect(within(card).getByText("60 / 100 · Needs work")).toBeVisible();
    expect(card).toHaveTextContent("No keywords found in the job description");
    expect(card).toHaveTextContent("All standard CV sections found");
    expect(card).toHaveTextContent(en.ats.breakdown.formatRules.wordCount);
  });

  it("counts the requirements by status", () => {
    renderUnsaved();
    const card = region(en.results.requirements.title);

    expect(card).toHaveTextContent(
      "5 requirements found in the job description.",
    );
    const rows = within(card).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "Met1",
      "Partial2",
      "Missing2",
    ]);
  });

  it("lists every requirement with a status badge and its note", () => {
    renderUnsaved();
    const list = region(en.results.gaps.title);
    const rows = within(list).getAllByRole("listitem");

    expect(rows).toHaveLength(5);
    expect(rows[3]).toHaveTextContent("GraphQL (nice to have)");
    expect(within(rows[3]!).getByText("Missing")).toBeInTheDocument();
    expect(rows[3]).toHaveTextContent(
      "Not in your profile. Kept out of the CV",
    );
    expect(within(rows[0]!).getByText("Met")).toBeInTheDocument();
  });

  it("previews the CV with rewritten lines marked and a legend", () => {
    const result = scored();
    renderUnsaved();
    const preview = region(en.results.preview.title);

    expect(within(preview).getByText("Jane Example")).toBeInTheDocument();
    // Only what the profile has: no LinkedIn or portfolio here.
    expect(
      within(preview).getByText(
        "jane@example.com · +1 555 0100 · github.com/jane-example",
      ),
    ).toBeInTheDocument();
    const marked = preview.querySelectorAll(`article .${REWRITTEN_CLASS}`);
    expect(marked.length).toBeGreaterThan(0);
    // The headline is always rewritten.
    expect(result.rewritten).toContain("headline");
    expect(
      within(preview)
        .getByText(result.generation.cv.headline.text)
        .closest(`.${REWRITTEN_CLASS}`),
    ).not.toBeNull();
    // Screen readers hear the mark too, in the UI language.
    expect(within(preview).getAllByText("Rewritten for this job:").length).toBe(
      marked.length,
    );
    expect(within(preview).getByText(en.results.preview.legend)).toBeVisible();
    expect(preview.querySelector('[lang="en"]')).not.toBeNull();
  });

  it("shows the AI warning above the preview", () => {
    renderUnsaved();

    expect(
      screen.getByText(
        "AI can make mistakes. Review every line before you send this CV.",
      ),
    ).toBeVisible();
  });

  it("lets the job details be edited before saving", async () => {
    const user = userEvent.setup();
    renderUnsaved();

    const edit = screen.getByRole("button", { name: "Edit job details" });
    await user.click(edit);
    // Only Done or Cancel close the editor: the toggle is gone meanwhile.
    expect(
      screen.queryByRole("button", { name: "Edit job details" }),
    ).toBeNull();
    expect(screen.getByRole("textbox", { name: "Job title" })).toHaveFocus();

    const title = screen.getByRole("textbox", { name: "Job title" });
    await user.clear(title);
    await user.type(title, "Senior Frontend Developer");
    await user.clear(screen.getByRole("textbox", { name: "Company" }));
    await user.clear(screen.getByRole("textbox", { name: "Location" }));
    await user.type(
      screen.getByRole("textbox", { name: "Location" }),
      "Lisbon",
    );
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Senior Frontend Developer · Company not stated",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Lisbon · Profile: Frontend")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Job title" })).toBeNull();
    const reopened = screen.getByRole("button", { name: "Edit job details" });
    expect(reopened).toHaveFocus();
  });

  it("refuses a blank job title and keeps the old one on Cancel", async () => {
    const user = userEvent.setup();
    renderUnsaved();

    await user.click(screen.getByRole("button", { name: "Edit job details" }));
    const title = screen.getByRole("textbox", { name: "Job title" });
    await user.clear(title);
    await user.type(title, "   ");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText(en.results.edit.titleRequired)).toBeInTheDocument();
    expect(title).toHaveAttribute("aria-invalid", "true");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Frontend Developer · Acme Labs",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Edit job details" }),
    ).toHaveFocus();
  });

  it("locks Save and Download while the job editor is open", async () => {
    const user = userEvent.setup();
    renderUnsaved();
    await user.click(screen.getByRole("button", { name: "Edit job details" }));

    // Saving with the editor open would save values the owner has not applied.
    expect(
      screen.getByRole("button", { name: "Save to My CVs" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeDisabled();
  });

  describe("Download PDF", () => {
    function pdfFetch(response: Response) {
      const fetchMock = vi.fn(async () => response);
      vi.stubGlobal("fetch", fetchMock);
      const createObjectURL = vi.fn(() => "blob:cv");
      const revokeObjectURL = vi.fn();
      vi.stubGlobal(
        "URL",
        Object.assign(URL, { createObjectURL, revokeObjectURL }),
      );
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(function (this: HTMLAnchorElement) {
          clicked.push({ href: this.href, download: this.download });
        });
      const clicked: Array<{ href: string; download: string }> = [];
      return { fetchMock, createObjectURL, revokeObjectURL, click, clicked };
    }

    const pdfResponse = () =>
      new Response(new Blob(["%PDF-1.7"]), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition":
            "attachment; filename*=UTF-8''Jane%20Example%20-%20Senior%20Dev%20-%20CV.pdf",
        },
      });

    it("posts the edited generation and saves the file under the server's name", async () => {
      const user = userEvent.setup();
      const pdf = pdfFetch(pdfResponse());
      const timeout = vi.spyOn(globalThis, "setTimeout");
      const result = scored();
      renderUnsaved(result);

      await user.click(
        screen.getByRole("button", { name: "Edit job details" }),
      );
      const title = screen.getByRole("textbox", { name: "Job title" });
      await user.clear(title);
      await user.type(title, "Senior Dev");
      await user.click(screen.getByRole("button", { name: "Done" }));
      await user.click(screen.getByRole("button", { name: "Download PDF" }));

      await waitFor(() => expect(pdf.clicked).toHaveLength(1));
      const [input, init] = (pdf.fetchMock.mock.calls[0] ?? []) as unknown as [
        string,
        RequestInit,
      ];
      expect(input).toBe("/api/cvs/pdf");
      expect(init.method).toBe("POST");
      expect(JSON.parse(String(init.body))).toEqual({
        profileId: JANE_PROFILE_ID,
        generation: {
          ...result.generation,
          job: { ...result.generation.job, title: "Senior Dev" },
        },
      });
      expect(pdf.clicked[0]).toEqual({
        href: "blob:cv",
        download: "Jane Example - Senior Dev - CV.pdf",
      });
      expect(document.querySelector("a[download]")).toBeNull();
      // Revoked later, so a slow browser still has the file when it reads it.
      expect(pdf.revokeObjectURL).not.toHaveBeenCalled();
      const revoke = timeout.mock.calls.find(([, delay]) => delay === 10_000);
      expect(revoke).toBeDefined();
      act(() => (revoke?.[0] as () => void)());
      expect(pdf.revokeObjectURL).toHaveBeenCalledWith("blob:cv");
    });

    it("releases the lock and shows the unknown error when saving the file throws", async () => {
      const user = userEvent.setup();
      const pdf = pdfFetch(pdfResponse());
      pdf.createObjectURL.mockImplementationOnce(() => {
        throw new Error("blocked");
      });
      renderUnsaved();

      await user.click(screen.getByRole("button", { name: "Download PDF" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        en.errors.unknown,
      );
      expect(
        screen.getByRole("button", { name: "Download PDF" }),
      ).toBeEnabled();
      expect(
        screen.getByRole("button", { name: "Save to My CVs" }),
      ).toBeEnabled();
      // A second try works: a fresh response, as the first body was read.
      pdf.fetchMock.mockImplementation(async () => pdfResponse());
      await user.click(screen.getByRole("button", { name: "Download PDF" }));
      await waitFor(() => expect(pdf.clicked).toHaveLength(1));
    });

    it("releases the lock when the link click throws", async () => {
      const user = userEvent.setup();
      const pdf = pdfFetch(pdfResponse());
      pdf.click.mockImplementationOnce(() => {
        throw new Error("blocked");
      });
      renderUnsaved();

      await user.click(screen.getByRole("button", { name: "Download PDF" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        en.errors.unknown,
      );
      expect(
        screen.getByRole("button", { name: "Download PDF" }),
      ).toBeEnabled();
      expect(document.querySelector("a[download]")).toBeNull();
    });

    it("shows the translated error the route returns", async () => {
      const user = userEvent.setup();
      pdfFetch(Response.json({ error: "profile_changed" }, { status: 409 }));
      renderUnsaved();

      await user.click(screen.getByRole("button", { name: "Download PDF" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        en.errors.profile_changed,
      );
    });

    it("shows the unknown error when the request fails", async () => {
      const user = userEvent.setup();
      const pdf = pdfFetch(pdfResponse());
      pdf.fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      renderUnsaved();

      await user.click(screen.getByRole("button", { name: "Download PDF" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        en.errors.unknown,
      );
    });

    it("downloads once for a double click", async () => {
      const user = userEvent.setup();
      const pdf = pdfFetch(pdfResponse());
      let answer: () => void = () => {};
      pdf.fetchMock.mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            answer = () => resolve(pdfResponse());
          }),
      );
      renderUnsaved();

      await user.dblClick(screen.getByRole("button", { name: "Download PDF" }));
      expect(
        screen.getByRole("button", { name: "Downloading…" }),
      ).toBeDisabled();
      expect(
        screen.getByRole("button", { name: "Save to My CVs" }),
      ).toBeDisabled();
      await act(async () => answer());

      await waitFor(() => expect(pdf.clicked).toHaveLength(1));
      expect(pdf.fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("Save to My CVs", () => {
    it("saves the result with the edited job", async () => {
      const user = userEvent.setup();
      save.mockResolvedValue({ ok: true, id: "cv-id" });
      const result = scored();
      renderUnsaved(result);

      await user.click(
        screen.getByRole("button", { name: "Edit job details" }),
      );
      await user.clear(screen.getByRole("textbox", { name: "Company" }));
      await user.type(screen.getByRole("textbox", { name: "Company" }), "Acme");
      await user.click(screen.getByRole("button", { name: "Done" }));
      await user.click(screen.getByRole("button", { name: "Save to My CVs" }));

      await waitFor(() => expect(push).toHaveBeenCalledWith("/cvs/cv-id"));
      expect(save).toHaveBeenCalledTimes(1);
      expect(save).toHaveBeenCalledWith({
        profileId: JANE_PROFILE_ID,
        jobDescription: JOB_DESCRIPTION,
        generation: {
          ...result.generation,
          job: { ...result.generation.job, company: "Acme" },
        },
      });
    });

    it("locks Save and Download while saving, and saves once", async () => {
      const user = userEvent.setup();
      let finish: (value: SaveCvResult) => void = () => {};
      save.mockImplementation(
        () => new Promise<SaveCvResult>((resolve) => (finish = resolve)),
      );
      renderUnsaved();

      await user.dblClick(
        screen.getByRole("button", { name: "Save to My CVs" }),
      );

      expect(screen.getByRole("button", { name: /Saving/ })).toBeDisabled();
      expect(
        screen.getByRole("button", { name: "Download PDF" }),
      ).toBeDisabled();
      expect(
        screen.getByRole("button", { name: "Edit job details" }),
      ).toBeDisabled();
      expect(save).toHaveBeenCalledTimes(1);

      await act(async () => finish({ ok: false, code: "profile_changed" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        en.errors.profile_changed,
      );
      expect(
        screen.getByRole("button", { name: "Save to My CVs" }),
      ).toBeEnabled();
    });

    it("shows the unknown error when the action throws", async () => {
      const user = userEvent.setup();
      save.mockRejectedValue(new Error("network"));
      renderUnsaved();

      await user.click(screen.getByRole("button", { name: "Save to My CVs" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        en.errors.unknown,
      );
    });
  });

  describe("saved mode", () => {
    it("shows the creation date, no Save and no job edit, and downloads the saved PDF", async () => {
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
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
        () => {},
      );
      renderWithIntl(
        <ResultsView
          snapshot={snapshotOf(nurseResult(), nurse())}
          mode="saved"
          cvId="5b2f0f6e-3c1d-4e8a-9b7c-2d4e6f8a0b1c"
          createdAt={new Date("2026-10-30T12:00:00Z")}
          now={new Date("2026-12-31T12:00:00Z")}
          actions={<button type="button">Delete CV</button>}
        />,
      );

      expect(
        screen.getByText("Springfield · Profile: Nursing · Created Oct 30"),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Save to My CVs" }),
      ).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Edit job details" }),
      ).toBeNull();
      expect(screen.getByRole("button", { name: "Delete CV" })).toBeVisible();
      expect(
        screen.getByText(
          "AI can make mistakes. Review every line before you send this CV.",
        ),
      ).toBeVisible();

      await user.click(screen.getByRole("button", { name: "Download PDF" }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(fetchMock.mock.calls[0]).toEqual([
        "/api/cvs/5b2f0f6e-3c1d-4e8a-9b7c-2d4e6f8a0b1c/pdf",
        { method: "GET" },
      ]);
    });
  });

  it("renders a saved CV whose profile was deleted from its snapshot alone", () => {
    // A saved row's profileId is null once its profile is gone; saved mode
    // takes no profile id at all.
    const savedRow = {
      profileId: null,
      snapshot: snapshotOf(janeResult(), jane()),
    };
    renderWithIntl(
      <ResultsView
        snapshot={savedRow.snapshot}
        mode="saved"
        cvId="7c3e1a2b-4d5f-4a6b-8c7d-9e0f1a2b3c4d"
        createdAt={new Date("2026-11-02T09:00:00Z")}
        now={new Date("2027-01-05T09:00:00Z")}
      />,
    );

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Frontend Developer · Acme Labs",
      }),
    ).toBeInTheDocument();
    expect(
      within(region(en.results.preview.title)).getByText("Jane Example"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    // Saved in another year than now: the year is shown.
    expect(
      screen.getByText("Remote · EU · Profile: Frontend · Created Nov 2, 2026"),
    ).toBeInTheDocument();
  });

  it("is translated into Portuguese", () => {
    renderWithIntl(
      <ResultsView
        snapshot={snapshotOf(scored(), jane())}
        mode="unsaved"
        profileId={JANE_PROFILE_ID}
        jobDescription={JOB_DESCRIPTION}
      />,
      "pt-BR",
    );

    expect(screen.getByRole("button", { name: "Baixar PDF" })).toBeVisible();
    expect(screen.getByText("86 / 100 · Ótima compatibilidade")).toBeVisible();
    // The CV itself stays in the job description's language.
    expect(screen.getByText("Experience")).toBeInTheDocument();
  });
});
