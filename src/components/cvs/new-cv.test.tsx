import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ProfileContent } from "@/core/schemas/profile";

import en from "../../../messages/en.json";
import ptBR from "../../../messages/pt-BR.json";
import {
  JANE_PROFILE_ID,
  JOB_DESCRIPTION,
  NURSE_JOB_DESCRIPTION,
  NURSE_PROFILE_ID,
  jane,
  janeResult,
  nurse,
  nurseResult,
} from "../../../tests/helpers/cv-result";
import { JobForm } from "./job-form";
import { NewCv, type NewCvProfile } from "./new-cv";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  unstable_rethrow: vi.fn(),
}));
vi.mock("@/app/actions/cvs", () => ({ saveCv: vi.fn() }));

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

/** Jane with 11 skills, as the Frontend profile of the design. */
function frontendContent(): ProfileContent {
  const content = jane();
  const extra = ["Accessibility", "Vitest", "Storybook"].map((name, i) => ({
    id: `k${content.skills.length + i + 1}`,
    name,
  }));
  return { ...content, skills: [...content.skills, ...extra] };
}

const frontend: NewCvProfile = {
  id: JANE_PROFILE_ID,
  name: "Frontend",
  tagline: "React + Next.js",
  content: frontendContent(),
};
const nursing: NewCvProfile = {
  id: NURSE_PROFILE_ID,
  name: "Nursing",
  tagline: "Medical-surgical care",
  content: nurse(),
};

const descriptionBox = () =>
  screen.getByRole("textbox", { name: "2. Paste the job description" });
const generateButton = () =>
  screen.getByRole("button", { name: "Generate CV" });
const TOO_SHORT = en.newCv.form.descriptionTooShort;

describe("JobForm", () => {
  it("shows each profile as a radio card with name, tagline and skill count", () => {
    renderWithIntl(
      <JobForm profiles={[frontend, nursing]} onGenerate={vi.fn()} />,
    );

    const group = screen.getByRole("group", { name: "1. Choose a profile" });
    expect(
      within(group).getByRole("radio", {
        name: "Frontend — React + Next.js · 11 skills",
      }),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole("radio", {
        name: "Nursing — Medical-surgical care · 5 skills",
      }),
    ).toBeInTheDocument();
  });

  it("leaves the tagline out of a card when the profile has none", () => {
    renderWithIntl(
      <JobForm profiles={[{ ...nursing, tagline: "" }]} onGenerate={vi.fn()} />,
    );

    expect(
      screen.getByRole("radio", { name: "Nursing — 5 skills" }),
    ).toBeInTheDocument();
  });

  it("counts the characters of the job description as it is typed", async () => {
    const user = userEvent.setup();
    renderWithIntl(<JobForm profiles={[frontend]} onGenerate={vi.fn()} />);

    expect(screen.getByText("0 / 20,000 characters")).toBeInTheDocument();
    await user.click(descriptionBox());
    await user.paste("Registered nurse, nights");

    expect(screen.getByText("24 / 20,000 characters")).toBeInTheDocument();
    expect(descriptionBox()).toHaveAttribute("maxlength", "20000");
  });

  it("refuses a description of 49 characters", async () => {
    const user = userEvent.setup();
    const onGenerate = vi.fn();
    renderWithIntl(<JobForm profiles={[frontend]} onGenerate={onGenerate} />);

    await user.click(descriptionBox());
    await user.paste("x".repeat(49));
    await user.click(generateButton());

    expect(screen.getByText(TOO_SHORT)).toBeInTheDocument();
    expect(descriptionBox()).toHaveAttribute("aria-invalid", "true");
    expect(descriptionBox()).toHaveAccessibleDescription(
      expect.stringContaining(TOO_SHORT),
    );
    expect(onGenerate).not.toHaveBeenCalled();
  });

  it("refuses a description that is only whitespace", async () => {
    const user = userEvent.setup();
    const onGenerate = vi.fn();
    renderWithIntl(<JobForm profiles={[frontend]} onGenerate={onGenerate} />);

    await user.click(descriptionBox());
    await user.paste(" \n\t ".repeat(20));
    await user.click(generateButton());

    expect(screen.getByText(TOO_SHORT)).toBeInTheDocument();
    expect(onGenerate).not.toHaveBeenCalled();
  });

  it("asks for a profile when none is chosen", async () => {
    const user = userEvent.setup();
    const onGenerate = vi.fn();
    renderWithIntl(
      <JobForm profiles={[frontend, nursing]} onGenerate={onGenerate} />,
    );

    await user.click(descriptionBox());
    await user.paste(JOB_DESCRIPTION);
    await user.click(generateButton());

    expect(screen.getByText(en.newCv.form.profileRequired)).toBeInTheDocument();
    expect(onGenerate).not.toHaveBeenCalled();
  });

  it("sends the chosen profile and the description exactly as pasted", async () => {
    const user = userEvent.setup();
    const onGenerate = vi.fn();
    renderWithIntl(
      <JobForm profiles={[frontend, nursing]} onGenerate={onGenerate} />,
    );
    const pasted = `  ${"y".repeat(50)}  `;

    await user.click(screen.getByRole("radio", { name: /^Nursing/ }));
    await user.click(descriptionBox());
    await user.paste(pasted);
    await user.click(generateButton());

    expect(onGenerate).toHaveBeenCalledWith({
      profileId: NURSE_PROFILE_ID,
      jobDescription: pasted,
    });
  });

  it("picks the only profile by itself", async () => {
    const user = userEvent.setup();
    const onGenerate = vi.fn();
    renderWithIntl(<JobForm profiles={[nursing]} onGenerate={onGenerate} />);

    expect(screen.getByRole("radio", { name: /^Nursing/ })).toBeChecked();
    await user.click(descriptionBox());
    await user.paste(NURSE_JOB_DESCRIPTION);
    await user.click(generateButton());

    expect(onGenerate).toHaveBeenCalledWith({
      profileId: NURSE_PROFILE_ID,
      jobDescription: NURSE_JOB_DESCRIPTION,
    });
  });

  it("shows an empty state with a link to create a profile when there are none", () => {
    renderWithIntl(<JobForm profiles={[]} onGenerate={vi.fn()} />);

    expect(
      screen.getByRole("link", { name: en.newCv.empty.action }),
    ).toHaveAttribute("href", "/profiles/new");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Generate CV" })).toBeNull();
  });

  it("never shows a live requirement count", async () => {
    const user = userEvent.setup();
    const { container } = renderWithIntl(
      <JobForm profiles={[frontend]} onGenerate={vi.fn()} />,
    );

    await user.click(descriptionBox());
    await user.paste(JOB_DESCRIPTION);

    expect(container).not.toHaveTextContent(/requirements? detected/i);
    expect(JSON.stringify(en)).not.toMatch(/detected/i);
  });

  it("is translated into Portuguese, plurals included", () => {
    renderWithIntl(
      <JobForm
        profiles={[
          frontend,
          {
            ...nursing,
            content: {
              ...nursing.content,
              skills: nursing.content.skills.slice(0, 1),
            },
          },
        ]}
        onGenerate={vi.fn()}
      />,
      "pt-BR",
    );

    expect(
      screen.getByRole("radio", {
        name: "Frontend — React + Next.js · 11 habilidades",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", {
        name: "Nursing — Medical-surgical care · 1 habilidade",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("0 / 20.000 caracteres")).toBeInTheDocument();
  });
});

/** A fetch whose NDJSON body the test writes line by line. */
function streamingFetch() {
  const bodies: unknown[] = [];
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const encoder = new TextEncoder();
  const fetchMock = vi.fn(
    async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      controller = undefined;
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

const progress = (
  step: number,
  id: "keywords" | "requirements" | "write" | "score",
  values?: Record<string, string | number>,
) => ({ type: "progress", step, total: 4, id, ...(values && { values }) });

describe("New CV flow", () => {
  let stream: ReturnType<typeof streamingFetch>;

  beforeEach(() => {
    stream = streamingFetch();
    vi.stubGlobal("fetch", stream.fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function startGenerating(
    user: ReturnType<typeof userEvent.setup>,
    profiles: NewCvProfile[] = [frontend, nursing],
    profileName = "Frontend",
    description = JOB_DESCRIPTION,
  ) {
    renderWithIntl(<NewCv profiles={profiles} />);
    await user.click(
      screen.getByRole("radio", { name: new RegExp(`^${profileName}`) }),
    );
    await user.click(descriptionBox());
    await user.paste(description);
    await user.click(generateButton());
    await waitFor(() => expect(stream.ready()).toBe(true));
  }

  it("starts on job details, step 1 of 3", () => {
    renderWithIntl(<NewCv profiles={[frontend]} />);

    expect(
      screen.getByRole("heading", { level: 1, name: en.newCv.headings.job }),
    ).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 3 · Job details")).toBeInTheDocument();
  });

  it("posts the inputs, focuses the generating heading and streams progress", async () => {
    const user = userEvent.setup();
    await startGenerating(user);

    const heading = screen.getByRole("heading", {
      level: 1,
      name: en.newCv.headings.generating,
    });
    expect(heading).toHaveFocus();
    expect(screen.getByText("Step 2 of 3 · Generating")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Keep this page open. Nothing is saved until you choose Save to My CVs.",
      ),
    ).toBeInTheDocument();

    const [input, init] = stream.fetchMock.mock.calls[0] ?? [];
    expect(input).toBe("/api/cvs/generate");
    expect(init?.method).toBe("POST");
    expect(stream.bodies[0]).toEqual({
      profileId: JANE_PROFILE_ID,
      jobDescription: JOB_DESCRIPTION,
    });

    stream.send({
      type: "job",
      job: {
        title: "Frontend Developer",
        company: "Acme Labs",
        location: "Remote",
        language: "en",
      },
    });
    expect(
      await screen.findByText("Frontend Developer · Acme Labs"),
    ).toBeInTheDocument();

    stream.send(progress(1, "keywords", { count: 9 }));
    stream.send(
      progress(2, "requirements", { count: 5, profileName: "Frontend" }),
    );
    expect(await screen.findByText("5 requirements found")).toBeInTheDocument();
    expect(screen.getByText("Profile: Frontend")).toBeInTheDocument();
    stream.send(progress(3, "write"));
    expect(
      await screen.findByText("Only facts from your profile"),
    ).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "75",
    );
  });

  it("shows the job from the result, not the first job event, and focuses it", async () => {
    const user = userEvent.setup();
    await startGenerating(user);

    stream.send({
      type: "job",
      job: {
        title: "Frontend Engineer",
        company: null,
        location: null,
        language: "en",
      },
    });
    expect(
      await screen.findByText("Frontend Engineer · Company not stated"),
    ).toBeInTheDocument();
    stream.send(progress(4, "score"));
    stream.send({ type: "result", result: janeResult() });
    stream.end();

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "Frontend Developer · Acme Labs",
    });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByText("Step 3 of 3 · Results")).toBeInTheDocument();
    expect(
      screen.getByText("Remote · EU · Profile: Frontend"),
    ).toBeInTheDocument();
  });

  it("works the same for a nursing job", async () => {
    const user = userEvent.setup();
    await startGenerating(
      user,
      [frontend, nursing],
      "Nursing",
      NURSE_JOB_DESCRIPTION,
    );

    stream.send(
      progress(2, "requirements", { count: 1, profileName: "Nursing" }),
    );
    expect(await screen.findByText("1 requirement found")).toBeInTheDocument();
    stream.send({ type: "result", result: nurseResult() });
    stream.end();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Registered Nurse, Medical-Surgical · Riverside Example Medical Center",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Maria Example/)).toBeInTheDocument();
  });

  it("lists the broken rules of a failed check, then Try again re-sends the inputs", async () => {
    const user = userEvent.setup();
    await startGenerating(user);

    stream.send(progress(1, "keywords", { count: 9 }));
    stream.send({
      type: "error",
      code: "check_failed",
      violations: ["unsourced_number at experience.e1.0"],
    });
    stream.end();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(en.errors.check_failed);
    expect(
      within(alert).getByText("unsourced_number at experience.e1.0"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: en.newCv.headings.generating,
      }),
    ).toHaveFocus();
    await waitFor(() => expect(stream.fetchMock).toHaveBeenCalledTimes(2));
    expect(stream.bodies[1]).toEqual(stream.bodies[0]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
  });

  it("goes back to job details with the inputs kept", async () => {
    const user = userEvent.setup();
    await startGenerating(
      user,
      [frontend, nursing],
      "Nursing",
      NURSE_JOB_DESCRIPTION,
    );

    stream.send({ type: "error", code: "rate_limited" });
    stream.end();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      en.errors.rate_limited,
    );
    await user.click(
      screen.getByRole("button", { name: "Back to job details" }),
    );

    expect(
      screen.getByRole("heading", { level: 1, name: en.newCv.headings.job }),
    ).toHaveFocus();
    expect(screen.getByRole("radio", { name: /^Nursing/ })).toBeChecked();
    expect(descriptionBox()).toHaveValue(NURSE_JOB_DESCRIPTION);
  });

  it("shows the unknown error when the request itself fails", async () => {
    const user = userEvent.setup();
    stream.fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderWithIntl(<NewCv profiles={[frontend]} />);

    await user.click(descriptionBox());
    await user.paste(JOB_DESCRIPTION);
    await user.click(generateButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      en.errors.unknown,
    );
  });

  it("treats a stream that ends without a result as unknown", async () => {
    const user = userEvent.setup();
    await startGenerating(user);

    stream.send(progress(1, "keywords", { count: 2 }));
    stream.end();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      en.errors.unknown,
    );
  });
});
