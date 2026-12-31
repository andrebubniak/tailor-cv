import fs from "node:fs";
import path from "node:path";

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import NewProfilePage from "@/app/profiles/new/page";
import { MAX_UPLOAD_BYTES } from "@/core/files";
import { ProfileContentSchema } from "@/core/schemas/profile";
import { AnalyzeEventSchema, type ProgressEvent } from "@/core/schemas/stream";

import en from "../../../messages/en.json";
import ptBR from "../../../messages/pt-BR.json";
import nurse from "../../../tests/fixtures/nurse.profile.json";
import { AnalyzeStep } from "./analyze-step";
import { wizardReducer, type WizardState } from "./profile-wizard";
import { UploadStep } from "./upload-step";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/app/actions/profiles", () => ({
  saveProfile: vi.fn(async () => ({ ok: true, id: "saved-id" })),
}));

const PDF_MIME = "application/pdf";
const NURSE_FILE = "nurse-example-cv.pdf";
const PENDING_KEY = "0f8fad5b-d9cb-469f-a165-70867728950e.pdf";
const nurseBytes = new Uint8Array(
  // From the repo root: under jsdom, import.meta.url is not a file URL.
  fs.readFileSync(path.resolve("tests/fixtures/files", NURSE_FILE)),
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

/** A PDF-looking file of exactly `size` bytes. */
function pdfOfSize(name: string, size: number, type = PDF_MIME) {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode("%PDF-1.7\n"));
  return new File([bytes], name, { type });
}

const nurseFile = () => new File([nurseBytes], NURSE_FILE, { type: PDF_MIME });

// Without applyAccept: false, user-event drops files the input's `accept`
// does not list, but a person can still pick "All files" in the dialog.
const setup = () => userEvent.setup({ applyAccept: false });

const fileInput = () => screen.getByLabelText("Choose file");
const nameInput = () => screen.getByRole("textbox", { name: "Profile name" });
const analyzeButton = () => screen.getByRole("button", { name: "Analyze CV" });
/** The stepper, which takes focus on every step change. */
const stepGroup = (name: string) => screen.getByRole("group", { name });

const ANALYZE_IDS = [
  "contact",
  "experience",
  "projects",
  "education",
  "skills",
] as const;

function progressEvent(
  step: number,
  values: Record<string, number>,
): ProgressEvent {
  return {
    type: "progress",
    step,
    total: 5,
    id: ANALYZE_IDS[step - 1] ?? "contact",
    values,
  };
}

describe("UploadStep", () => {
  const follows = (a: Element, b: Element) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it("shows the drop zone: heading, size hint, then Choose file", () => {
    renderWithIntl(<UploadStep initialName="" onAnalyze={vi.fn()} />);

    const zone = screen.getByRole("group", { name: "Upload your current CV" });
    expect(
      screen.getByRole("heading", { level: 2, name: "Upload your current CV" }),
    ).toBeVisible();
    // Dragging is described for assistive tech too.
    expect(zone).toHaveAccessibleDescription("You can also drag your CV here.");
    const hint = screen.getByText("PDF or DOCX, up to 5 MB.");
    expect(zone).toContainElement(hint);
    expect(follows(hint, fileInput())).toBe(true);
    expect(fileInput()).toHaveAccessibleDescription("PDF or DOCX, up to 5 MB.");
  });

  it("puts Analyze CV, then Cancel as a link, below the card", () => {
    renderWithIntl(<UploadStep initialName="" onAnalyze={vi.fn()} />);

    const form = analyzeButton().closest("form")!;
    const card = [...form.children].find((child) =>
      child.contains(nameInput()),
    )!;
    expect(card).not.toContainElement(analyzeButton());
    const cancel = screen.getByRole("link", { name: "Cancel" });
    expect(cancel).toHaveAttribute("href", "/profiles");
    expect(card).not.toContainElement(cancel);
    expect(follows(card, analyzeButton())).toBe(true);
    expect(follows(analyzeButton(), cancel)).toBe(true);
  });

  it("makes Cancel a button when it goes back to a saved profile", async () => {
    const user = setup();
    const onCancel = vi.fn();
    renderWithIntl(
      <UploadStep initialName="" onAnalyze={vi.fn()} onCancel={onCancel} />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("is translated: drop zone and actions", () => {
    renderWithIntl(<UploadStep initialName="" onAnalyze={vi.fn()} />, "pt-BR");

    expect(
      screen.getByRole("heading", { level: 2, name: "Envie seu CV atual" }),
    ).toBeVisible();
    expect(screen.getByText("PDF ou DOCX, até 5 MB.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Cancelar" })).toBeVisible();
  });

  it("requires a profile name", async () => {
    const user = setup();
    const onAnalyze = vi.fn();
    renderWithIntl(<UploadStep initialName="" onAnalyze={onAnalyze} />);

    await user.upload(fileInput(), nurseFile());
    await user.click(analyzeButton());

    expect(screen.getByText("Enter a profile name.")).toBeInTheDocument();
    expect(nameInput()).toHaveAttribute("aria-invalid", "true");
    expect(nameInput()).toHaveAccessibleDescription(
      expect.stringContaining("Enter a profile name."),
    );
    expect(onAnalyze).not.toHaveBeenCalled();
  });

  it("asks for a file before analyzing", async () => {
    const user = setup();
    const onAnalyze = vi.fn();
    renderWithIntl(<UploadStep initialName="" onAnalyze={onAnalyze} />);

    await user.type(nameInput(), "Nursing");
    await user.click(analyzeButton());

    expect(screen.getByText("Choose a PDF or DOCX file.")).toBeInTheDocument();
    expect(onAnalyze).not.toHaveBeenCalled();
  });

  it("shows the selected file with its size and a remove button", async () => {
    const user = setup();
    renderWithIntl(<UploadStep initialName="" onAnalyze={vi.fn()} />);

    await user.upload(fileInput(), pdfOfSize(NURSE_FILE, 182 * 1024));

    expect(await screen.findByText(NURSE_FILE)).toBeInTheDocument();
    expect(screen.getByText("182 KB · ready to analyze")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: `Remove ${NURSE_FILE}` }),
    );
    expect(screen.queryByText(NURSE_FILE)).toBeNull();
  });

  it("shows sizes from 1 MB up in MB, in the UI language", async () => {
    const user = setup();
    renderWithIntl(<UploadStep initialName="" onAnalyze={vi.fn()} />, "pt-BR");

    await user.upload(
      screen.getByLabelText("Escolher arquivo"),
      pdfOfSize(NURSE_FILE, 1.5 * 1024 * 1024),
    );

    expect(
      await screen.findByText("1,5 MB · pronto para analisar"),
    ).toBeInTheDocument();
  });

  it("rejects a .txt file with the translated message", async () => {
    const user = setup();
    renderWithIntl(<UploadStep initialName="" onAnalyze={vi.fn()} />);

    await user.upload(
      fileInput(),
      new File(["Registered nurse"], "nurse-cv.txt", { type: "text/plain" }),
    );

    expect(await screen.findByText(en.errors.invalid_file_type)).toBeVisible();
    // Announced when it appears, as the focus stays on the file input.
    expect(screen.getByRole("alert")).toHaveTextContent(
      en.errors.invalid_file_type,
    );
    expect(fileInput()).toHaveAttribute("aria-invalid", "true");
    expect(fileInput()).toHaveAccessibleDescription(
      expect.stringContaining(en.errors.invalid_file_type),
    );
    expect(screen.queryByText(/ready to analyze/)).toBeNull();
  });

  it("rejects a file one byte over 5 MB", async () => {
    const user = setup();
    renderWithIntl(<UploadStep initialName="" onAnalyze={vi.fn()} />);

    await user.upload(fileInput(), pdfOfSize(NURSE_FILE, MAX_UPLOAD_BYTES + 1));

    expect(await screen.findByText(en.errors.file_too_large)).toBeVisible();
  });

  it("rejects a .pdf whose bytes are not a PDF", async () => {
    const user = setup();
    renderWithIntl(<UploadStep initialName="" onAnalyze={vi.fn()} />);

    await user.upload(
      fileInput(),
      new File(["just text"], NURSE_FILE, { type: PDF_MIME }),
    );

    expect(await screen.findByText(en.errors.invalid_file_type)).toBeVisible();
  });

  it("accepts a real file with no or a generic MIME type", async () => {
    const user = setup();
    const onAnalyze = vi.fn();
    renderWithIntl(<UploadStep initialName="" onAnalyze={onAnalyze} />);

    await user.type(nameInput(), "Nursing");
    await user.upload(
      fileInput(),
      new File([nurseBytes], "NURSE-CV.PDF", {
        type: "application/octet-stream",
      }),
    );
    expect(await screen.findByText("NURSE-CV.PDF")).toBeInTheDocument();
    await user.click(analyzeButton());

    expect(onAnalyze).toHaveBeenCalledWith(
      "Nursing",
      expect.objectContaining({ name: "NURSE-CV.PDF" }),
    );
  });

  it("hands over the trimmed name and the file", async () => {
    const user = setup();
    const onAnalyze = vi.fn();
    renderWithIntl(<UploadStep initialName="" onAnalyze={onAnalyze} />);

    await user.type(nameInput(), "  Nursing  ");
    await user.upload(fileInput(), nurseFile());
    await screen.findByText(NURSE_FILE);
    await user.click(analyzeButton());

    expect(onAnalyze).toHaveBeenCalledWith(
      "Nursing",
      expect.objectContaining({ name: NURSE_FILE }),
    );
  });

  it("gives a name example that is not tied to one field", () => {
    renderWithIntl(<UploadStep initialName="" onAnalyze={vi.fn()} />);
    expect(nameInput()).toHaveAccessibleDescription(
      "Helps you tell profiles apart, e.g. Nursing or Frontend.",
    );
  });

  it("keeps the given name and links Cancel to Profiles", () => {
    renderWithIntl(<UploadStep initialName="Nursing" onAnalyze={vi.fn()} />);

    expect(nameInput()).toHaveValue("Nursing");
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute(
      "href",
      "/profiles",
    );
  });
});

describe("AnalyzeStep", () => {
  it("puts Try again, then Back to upload as a link-style button, below the card", () => {
    renderWithIntl(
      <AnalyzeStep
        progress={[]}
        error="cut_off"
        onRetry={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    const alert = screen.getByRole("alert");
    const retry = screen.getByRole("button", { name: "Try again" });
    const back = screen.getByRole("button", { name: "Back to upload" });
    const card = alert.closest(".rounded-xl")!;
    expect(card).not.toContainElement(retry);
    expect(card).not.toContainElement(back);
    expect(
      retry.compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows the progress list from the start, at 0 %", () => {
    renderWithIntl(
      <AnalyzeStep
        progress={[]}
        error={null}
        onRetry={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(
      screen.getByText(
        "This usually takes under a minute. Nothing is saved until you review it.",
      ),
    ).toBeInTheDocument();
  });

  it("ticks completed steps with their details and the percentage", () => {
    renderWithIntl(
      <AnalyzeStep
        progress={[
          progressEvent(1, { links: 2 }),
          progressEvent(2, { count: 2 }),
          progressEvent(3, { count: 1 }),
        ]}
        error={null}
        onRetry={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "60",
    );
    expect(screen.getByText("60%")).toBeInTheDocument();
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "DoneContact detailsName, email, phone and 2 links",
      "DoneExperience2 roles found",
      "DoneProjects1 project found",
      "In progressEducation",
      "PendingSkills",
    ]);
  });

  it("uses the singular for one role, in both languages", () => {
    const props = {
      progress: [
        progressEvent(1, { links: 0 }),
        progressEvent(2, { count: 1 }),
      ],
      error: null,
      onRetry: vi.fn(),
      onBack: vi.fn(),
    };
    const { unmount } = renderWithIntl(<AnalyzeStep {...props} />);
    expect(screen.getByText("1 role found")).toBeInTheDocument();
    expect(
      screen.getByText("Name, email, phone and 0 links"),
    ).toBeInTheDocument();
    unmount();

    renderWithIntl(<AnalyzeStep {...props} />, "pt-BR");
    expect(screen.getByText("1 cargo encontrado")).toBeInTheDocument();
    expect(
      screen.getByText("Nome, e-mail, telefone e 0 links"),
    ).toBeInTheDocument();
  });

  it("shows an error with Try again and Back to upload", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onBack = vi.fn();
    renderWithIntl(
      <AnalyzeStep
        progress={[progressEvent(1, { links: 1 })]}
        error="rate_limited"
        onRetry={onRetry}
        onBack={onBack}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(en.errors.rate_limited);
    // The list stays, so the live region is not torn down.
    expect(screen.getByRole("progressbar")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await user.click(screen.getByRole("button", { name: "Back to upload" }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("says the CV could not be read when the model refuses", () => {
    renderWithIntl(
      <AnalyzeStep
        progress={[]}
        error="refused"
        onRetry={vi.fn()}
        onBack={vi.fn()}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "It wasn't possible to read this CV.",
    );
  });
});

/** A fetch whose NDJSON body the test writes line by line. */
function streamingFetch() {
  const bodies: FormData[] = [];
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const encoder = new TextEncoder();
  const fetchMock = vi.fn(
    async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(init?.body as FormData);
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          controller = c;
        },
      });
      return new Response(body, {
        headers: { "Content-Type": "application/x-ndjson" },
      });
    },
  );
  return {
    fetchMock,
    bodies,
    send(event: unknown) {
      controller?.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
    },
    end() {
      controller?.close();
    },
    ready: () => controller !== undefined,
  };
}

const resultEvent = AnalyzeEventSchema.parse({
  type: "result",
  tagline: "Medical-surgical and emergency care",
  content: nurse,
  pendingFileKey: PENDING_KEY,
  sourceFileName: NURSE_FILE,
});

describe("New profile page", () => {
  let stream: ReturnType<typeof streamingFetch>;

  beforeEach(() => {
    stream = streamingFetch();
    vi.stubGlobal("fetch", stream.fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function startAnalysis(user: ReturnType<typeof setup>) {
    renderWithIntl(<NewProfilePage />);
    await user.type(nameInput(), "Nursing");
    await user.upload(fileInput(), nurseFile());
    await screen.findByText(NURSE_FILE);
    await user.click(analyzeButton());
    await waitFor(() => expect(stream.ready()).toBe(true));
  }

  it("starts on the upload step of a three-step stepper", () => {
    renderWithIntl(<NewProfilePage />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "New profile" }),
    ).toBeInTheDocument();
    expect(stepGroup("Step 1 of 3 · Upload")).toBeInTheDocument();
    const current = screen
      .getAllByRole("listitem")
      .find((item) => item.getAttribute("aria-current") === "step");
    expect(current).toHaveTextContent("Upload");
    expect(screen.getByText("Step 1 of 3 · Upload")).toBeInTheDocument();
  });

  it("never calls the server for a file that fails the checks", async () => {
    const user = setup();
    renderWithIntl(<NewProfilePage />);

    await user.type(nameInput(), "Nursing");
    await user.upload(
      fileInput(),
      new File(["notes"], "nurse-cv.txt", { type: "text/plain" }),
    );
    expect(await screen.findByText(en.errors.invalid_file_type)).toBeVisible();
    await user.click(analyzeButton());

    expect(stream.fetchMock).not.toHaveBeenCalled();
  });

  it("posts the file, moves focus to the stepper and streams progress", async () => {
    const user = setup();
    await startAnalysis(user);

    expect(stepGroup("Step 2 of 3 · Analyze")).toHaveFocus();
    expect(
      screen.getByRole("heading", { level: 1, name: "New profile" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Step 2 of 3 · Analyze")).toBeInTheDocument();

    const [input, init] = stream.fetchMock.mock.calls[0] ?? [];
    expect(input).toBe("/api/profiles/analyze");
    expect(init?.method).toBe("POST");
    expect((stream.bodies[0]?.get("file") as File).name).toBe(NURSE_FILE);

    stream.send(progressEvent(1, { links: 0 }));
    stream.send(progressEvent(2, { count: 1 }));
    expect(await screen.findByText("1 role found")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "40",
    );
  });

  it("hands the draft to the review step and focuses the stepper", async () => {
    const user = setup();
    await startAnalysis(user);

    stream.send(progressEvent(5, { count: 8 }));
    stream.send(resultEvent);
    stream.end();

    await waitFor(() =>
      expect(stepGroup("Step 3 of 3 · Review")).toHaveFocus(),
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByText(
        `We filled this from ${NURSE_FILE}. Check every field before saving.`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Step 3 of 3 · Review")).toBeInTheDocument();
  });

  it("shows a streamed error, then Try again re-sends the same file", async () => {
    const user = setup();
    await startAnalysis(user);

    stream.send(progressEvent(1, { links: 1 }));
    stream.send({ type: "error", code: "cut_off" });
    stream.end();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      en.errors.cut_off,
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));

    // The button is gone; focus goes to the stepper, not to <body>.
    expect(stepGroup("Step 2 of 3 · Analyze")).toHaveFocus();
    await waitFor(() => expect(stream.fetchMock).toHaveBeenCalledTimes(2));
    expect((stream.bodies[1]?.get("file") as File).name).toBe(NURSE_FILE);
    expect(screen.queryByRole("alert")).toBeNull();
    // A fresh run starts from 0 %.
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
  });

  it("goes back to upload with the name kept and the file cleared", async () => {
    const user = setup();
    await startAnalysis(user);

    stream.send({ type: "error", code: "api_key_invalid" });
    stream.end();
    await user.click(
      await screen.findByRole("button", { name: "Back to upload" }),
    );

    expect(stepGroup("Step 1 of 3 · Upload")).toHaveFocus();
    expect(nameInput()).toHaveValue("Nursing");
    expect(screen.queryByText(NURSE_FILE)).toBeNull();
  });

  it("reviews the nurse draft and saves it with its pending file", async () => {
    const user = setup();
    await startAnalysis(user);
    stream.send(resultEvent);
    stream.end();

    expect(
      await screen.findByRole("textbox", { name: "Full name" }),
    ).toHaveValue(nurse.contact.fullName);
    expect(screen.getByRole("textbox", { name: "Tagline" })).toHaveValue(
      "Medical-surgical and emergency care",
    );
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    const { saveProfile } = await import("@/app/actions/profiles");
    expect(saveProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Nursing",
        pendingFileKey: PENDING_KEY,
        sourceFileName: NURSE_FILE,
      }),
    );
    expect(push).toHaveBeenCalledWith("/profiles");
  });

  it("goes from review back to upload with Upload a different CV, keeping the name", async () => {
    const user = setup();
    await startAnalysis(user);
    stream.send(resultEvent);
    stream.end();

    await user.click(
      await screen.findByRole("button", { name: "Upload a different CV" }),
    );

    expect(stepGroup("Step 1 of 3 · Upload")).toHaveFocus();
    expect(nameInput()).toHaveValue("Nursing");
    expect(screen.queryByText(NURSE_FILE)).toBeNull();
  });

  it("starts one request for a double submit", async () => {
    const user = setup();
    renderWithIntl(<NewProfilePage />);
    await user.type(nameInput(), "Nursing");
    await user.upload(fileInput(), nurseFile());
    await screen.findByText(NURSE_FILE);
    const form = analyzeButton().closest("form");

    act(() => {
      form?.requestSubmit();
      form?.requestSubmit();
    });

    await waitFor(() => expect(stream.fetchMock).toHaveBeenCalled());
    expect(stream.fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries once for a double click on Try again", async () => {
    const user = setup();
    await startAnalysis(user);
    stream.send({ type: "error", code: "rate_limited" });
    stream.end();
    const retry = await screen.findByRole("button", { name: "Try again" });

    act(() => {
      retry.click();
      retry.click();
    });

    await waitFor(() => expect(stream.fetchMock).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stream.fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the connection message only when the server reports it", async () => {
    const user = setup();
    await startAnalysis(user);
    stream.send({ type: "error", code: "connection" });
    stream.end();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      en.errors.connection,
    );
  });

  it("shows the generic message when the request cannot be sent", async () => {
    stream.fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const user = setup();
    renderWithIntl(<NewProfilePage />);
    await user.type(nameInput(), "Nursing");
    await user.upload(fileInput(), nurseFile());
    await screen.findByText(NURSE_FILE);
    await user.click(analyzeButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      en.errors.unknown,
    );
  });

  it("treats a stream that ends without a result as unknown", async () => {
    const user = setup();
    await startAnalysis(user);

    stream.send(progressEvent(1, { links: 0 }));
    stream.end();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      en.errors.unknown,
    );
  });

  it("is translated", async () => {
    renderWithIntl(<NewProfilePage />, "pt-BR");
    expect(
      screen.getByRole("heading", { level: 1, name: "Novo perfil" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Envie seu CV atual. A IA o lê, depois você revisa cada campo.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Perfis" })).toHaveAttribute(
      "href",
      "/profiles",
    );
    expect(
      screen.getByRole("button", { name: "Analisar CV" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cancelar" })).toHaveAttribute(
      "href",
      "/profiles",
    );
    expect(
      screen.getByRole("group", { name: "Envie seu CV atual" }),
    ).toHaveAccessibleDescription("Você também pode arrastar seu CV até aqui.");
    expect(stepGroup("Etapa 1 de 3 · Envio")).toBeInTheDocument();
  });

  it("opens with a back link, the title, the subtitle, then the stepper", () => {
    renderWithIntl(<NewProfilePage />);

    const back = screen.getByRole("link", { name: "Profiles" });
    const title = screen.getByRole("heading", {
      level: 1,
      name: "New profile",
    });
    const subtitle = screen.getByText(
      "Upload your current CV. AI reads it, then you review every field.",
    );
    const stepper = stepGroup("Step 1 of 3 · Upload");

    expect(back).toHaveAttribute("href", "/profiles");
    const order = [back, title, subtitle, stepper];
    for (let i = 1; i < order.length; i++) {
      expect(
        order[i - 1]!.compareDocumentPosition(order[i]!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });
});

describe("wizardReducer uploadDifferent", () => {
  const review: WizardState = {
    step: "review",
    draft: {
      profileName: "Nursing",
      tagline: "",
      content: ProfileContentSchema.parse(nurse),
      upload: { pendingFileKey: PENDING_KEY, sourceFileName: NURSE_FILE },
    },
  };

  it("drops the draft and keeps the name as typed", () => {
    expect(
      wizardReducer(review, { type: "uploadDifferent", profileName: "ER" }),
    ).toEqual({ step: "upload", profileName: "ER" });
  });

  it("falls back to the first name when the typed one is blank", () => {
    expect(
      wizardReducer(review, { type: "uploadDifferent", profileName: "  " }),
    ).toEqual({ step: "upload", profileName: "Nursing" });
  });

  it("is ignored outside the review step", () => {
    const upload: WizardState = { step: "upload", profileName: "A" };
    expect(
      wizardReducer(upload, { type: "uploadDifferent", profileName: "B" }),
    ).toBe(upload);
  });
});

describe("wizardReducer cancelUpload", () => {
  const stored = {
    profileName: "Nursing",
    tagline: "Registered nurse",
    content: ProfileContentSchema.parse(nurse),
  };

  it("goes from upload back to the saved profile", () => {
    expect(
      wizardReducer(
        { step: "upload", profileName: "ER" },
        { type: "cancelUpload", stored },
      ),
    ).toEqual({ step: "review", draft: stored });
  });

  it("is ignored outside the upload step", () => {
    const review: WizardState = { step: "review", draft: stored };
    expect(wizardReducer(review, { type: "cancelUpload", stored })).toBe(
      review,
    );
  });
});
