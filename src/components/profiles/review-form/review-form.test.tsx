import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveProfile } from "@/app/actions/profiles";
import {
  ensureIds,
  ProfileContentSchema,
  type ProfileContentInput,
  type ProfileForm,
} from "@/core/schemas/profile";

import en from "../../../../messages/en.json";
import ptBR from "../../../../messages/pt-BR.json";
import janeJson from "../../../../tests/fixtures/jane-example.profile.json";
import nurseJson from "../../../../tests/fixtures/nurse.profile.json";
import { ReviewForm } from "./review-form";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/app/actions/profiles", () => ({ saveProfile: vi.fn() }));
const save = vi.mocked(saveProfile);

const PENDING_KEY = "0f8fad5b-d9cb-469f-a165-70867728950e.pdf";
const jane = () => ProfileContentSchema.parse(janeJson);
const nurse = () => ProfileContentSchema.parse(nurseJson);

function renderForm(
  options: {
    content?: ProfileContentInput;
    locale?: "en" | "pt-BR";
    upload?: boolean;
    profileId?: string;
    onUploadDifferent?: (name: string) => void;
  } = {},
) {
  const { content = jane(), locale = "en", upload = true } = options;
  const ui: ReactNode = (
    <ReviewForm
      initial={{ name: "Frontend", tagline: "React + Next.js", content }}
      {...(upload && {
        upload: { pendingFileKey: PENDING_KEY, sourceFileName: "Jane CV.pdf" },
      })}
      {...(options.profileId && { profileId: options.profileId })}
      {...(options.onUploadDifferent && {
        onUploadDifferent: options.onUploadDifferent,
      })}
    />
  );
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

const textbox = (name: string) => screen.getByRole("textbox", { name });
const button = (name: string) => screen.getByRole("button", { name });
const saveButton = () => button("Save profile");
const editFirstJob = () => button("Edit Software Developer · Example Corp");
const firstJob = () =>
  screen.getByRole("group", { name: "Software Developer · Example Corp" });
const bulletTexts = (scope: HTMLElement) =>
  within(scope)
    .getAllByRole("textbox", { name: /^Bullet \d+$/ })
    .map((box) => (box as HTMLTextAreaElement).value);
const savedForm = () => save.mock.calls[0]?.[0] as ProfileForm;

beforeEach(() => {
  vi.clearAllMocks();
  save.mockResolvedValue({
    ok: true,
    id: "3f2b8c1e-9d4a-4f6b-8a2c-1e5d7b9c0a12",
  });
});

describe("ReviewForm — layout", () => {
  it("shows a banner with the source file name", () => {
    renderForm();
    expect(
      screen.getByText(
        "We filled this from Jane CV.pdf. Check every field before saving.",
      ),
    ).toBeInTheDocument();
  });

  it("has no banner without a new upload (edit mode)", () => {
    renderForm({ upload: false });
    expect(screen.queryByText(/We filled this from/)).not.toBeInTheDocument();
  });

  it("fills Basics, including the Tagline and the profile name", () => {
    renderForm();
    expect(textbox("Full name")).toHaveValue("Jane Example");
    expect(textbox("Email")).toHaveValue("jane@example.com");
    expect(textbox("Tagline")).toHaveValue("React + Next.js");
    expect(textbox("Tagline")).toHaveAttribute("maxlength", "60");
    expect(textbox("Profile name")).toHaveValue("Frontend");
    for (const name of ["LinkedIn", "GitHub", "Portfolio"]) {
      expect(textbox(name)).toBeInTheDocument();
    }
  });

  it("shows every item collapsed at first", () => {
    renderForm();
    expect(editFirstJob()).toBeInTheDocument();
    expect(button("Edit IT Intern · Sample Labs")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Role" })).toBeNull();
  });
});

describe("ReviewForm — items", () => {
  it("expands an item in place with the pencil; the others stay collapsed", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(editFirstJob());

    const card = firstJob();
    expect(within(card).getByRole("textbox", { name: "Role" })).toHaveValue(
      "Software Developer",
    );
    expect(within(card).getByRole("textbox", { name: "Role" })).toHaveFocus();
    expect(screen.getAllByRole("textbox", { name: "Role" })).toHaveLength(1);
    expect(button("Edit IT Intern · Sample Labs")).toBeInTheDocument();
  });

  it("collapses with Done and returns focus to the pencil", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(editFirstJob());

    await user.click(within(firstJob()).getByRole("button", { name: "Done" }));

    expect(screen.queryByRole("textbox", { name: "Role" })).toBeNull();
    expect(editFirstJob()).toHaveFocus();
  });

  it("adds, removes and reorders bullets", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(editFirstJob());
    const card = firstJob();
    const original = bulletTexts(card);
    expect(original).toHaveLength(3);

    await user.click(within(card).getByRole("button", { name: "Add bullet" }));
    expect(bulletTexts(card)).toEqual([...original, ""]);
    expect(
      within(card).getByRole("textbox", { name: "Bullet 4" }),
    ).toHaveFocus();

    await user.click(
      within(card).getByRole("button", { name: "Remove bullet 4" }),
    );
    expect(bulletTexts(card)).toEqual(original);

    await user.click(
      within(card).getByRole("button", { name: "Move bullet 1 down" }),
    );
    expect(bulletTexts(card)).toEqual([original[1], original[0], original[2]]);
    expect(
      within(card).getByRole("button", { name: "Move bullet 2 down" }),
    ).toHaveFocus();

    await user.click(
      within(card).getByRole("button", { name: "Move bullet 3 up" }),
    );
    expect(bulletTexts(card)).toEqual([original[1], original[2], original[0]]);
    expect(
      within(card).getByRole("button", { name: "Move bullet 1 up" }),
    ).toBeDisabled();
  });

  it("disables the end date while Present is checked", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(editFirstJob());
    const card = firstJob();
    const present = within(card).getByRole("checkbox", { name: "Present" });
    const end = within(card).getByRole("group", { name: "End" });

    expect(present).toBeChecked();
    expect(within(end).getByRole("combobox", { name: "Month" })).toBeDisabled();
    expect(within(end).getByRole("textbox", { name: "Year" })).toBeDisabled();

    await user.click(present);
    expect(within(end).getByRole("combobox", { name: "Month" })).toBeEnabled();
    expect(within(end).getByRole("textbox", { name: "Year" })).toBeEnabled();
  });

  it("shows a month select with month names and a numeric year", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(editFirstJob());
    const start = within(firstJob()).getByRole("group", { name: "Start" });

    const month = within(start).getByRole("combobox", { name: "Month" });
    expect(month).toHaveDisplayValue("March");
    expect(within(month).getAllByRole("option")).toHaveLength(13);
    const year = within(start).getByRole("textbox", { name: "Year" });
    expect(year).toHaveValue("2023");
    expect(year).toHaveAttribute("inputmode", "numeric");
  });

  it("names the months in the UI language", async () => {
    const user = userEvent.setup();
    renderForm({ locale: "pt-BR" });
    await user.click(
      screen.getByRole("button", {
        name: "Editar Software Developer · Example Corp",
      }),
    );
    expect(
      screen.getAllByRole("option", { name: "janeiro" }).length,
    ).toBeGreaterThan(0);
  });

  it("shows unknown dates and years empty, without forcing Present", async () => {
    const user = userEvent.setup();
    const content = jane();
    content.experience[1]!.start = null;
    content.experience[1]!.end = "";
    content.education[0]!.startYear = null;
    content.education[0]!.endYear = null;
    renderForm({ content });

    await user.click(button("Edit IT Intern · Sample Labs"));
    const card = screen.getByRole("group", { name: "IT Intern · Sample Labs" });
    const start = within(card).getByRole("group", { name: "Start" });
    const end = within(card).getByRole("group", { name: "End" });
    expect(within(start).getByRole("combobox")).toHaveValue("");
    expect(within(start).getByRole("textbox")).toHaveValue("");
    expect(within(end).getByRole("combobox")).toHaveValue("");
    expect(within(end).getByRole("textbox")).toHaveValue("");
    expect(
      within(card).getByRole("checkbox", { name: "Present" }),
    ).not.toBeChecked();

    await user.click(
      button("Edit B.Sc. Computer Science · Example University"),
    );
    expect(textbox("Start year")).toHaveValue("");
    expect(textbox("End year")).toHaveValue("");

    await user.click(saveButton());
    const sent = savedForm().content;
    expect(sent.experience[1]).toMatchObject({ start: null, end: "" });
    expect(sent.education[0]).toMatchObject({ startYear: null, endYear: null });
  });

  it("adds an experience, opens it and deletes it", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(button("Add experience"));
    const card = screen.getByRole("group", { name: "Experience 3" });
    expect(within(card).getByRole("textbox", { name: "Role" })).toHaveFocus();

    await user.click(
      within(card).getByRole("button", { name: "Delete Experience 3" }),
    );
    expect(screen.queryByRole("group", { name: "Experience 3" })).toBeNull();
    expect(button("Add experience")).toHaveFocus();
  });

  it("labels project technologies neutrally, in both languages", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(button("Edit LMS platform"));
    expect(screen.getByText("Tools & technologies")).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Add a tool or technology" }),
    ).toBeInTheDocument();
  });
});

describe("ReviewForm — skills", () => {
  it("adds a skill on Enter without submitting", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(textbox("Add a skill"), "Docker{Enter}");

    expect(button("Remove Docker")).toBeInTheDocument();
    expect(textbox("Add a skill")).toHaveValue("");
    expect(save).not.toHaveBeenCalled();
  });

  it("ignores a duplicate in another case", async () => {
    const user = userEvent.setup();
    renderForm();
    const before = screen.getAllByRole("button", { name: /^Remove / }).length;

    await user.type(textbox("Add a skill"), "react{Enter}");

    expect(screen.getAllByRole("button", { name: /^Remove / })).toHaveLength(
      before,
    );
    expect(screen.queryByRole("button", { name: "Remove react" })).toBeNull();
  });

  it("removes a skill with ×", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(button("Remove React"));

    expect(screen.queryByRole("button", { name: "Remove React" })).toBeNull();
    expect(textbox("Add a skill")).toHaveFocus();
    await user.click(saveButton());
    expect(savedForm().content.skills.map((skill) => skill.name)).not.toContain(
      "React",
    );
  });

  it("works for a nurse's skills too", async () => {
    const user = userEvent.setup();
    renderForm({ content: nurse() });
    const first = nurse().skills[0]!.name;

    await user.type(textbox("Add a skill"), `${first.toUpperCase()}{Enter}`);
    await user.type(textbox("Add a skill"), "Wound care{Enter}");

    expect(
      screen.getAllByRole("button", { name: `Remove ${first}` }),
    ).toHaveLength(1);
    expect(button("Remove Wound care")).toBeInTheDocument();
  });
});

describe("ReviewForm — validation", () => {
  it("shows an inline error and a summary that links to the field", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.clear(textbox("Full name"));

    await user.click(saveButton());

    expect(save).not.toHaveBeenCalled();
    const fullName = textbox("Full name");
    expect(fullName).toHaveAccessibleDescription("Fill in this field.");
    expect(fullName).toHaveAttribute("aria-invalid", "true");

    const summary = screen.getByRole("alert");
    expect(summary).toHaveFocus();
    expect(summary).toHaveTextContent("1 field needs your attention");
    const link = within(summary).getByRole("link", {
      name: "Full name: Fill in this field.",
    });
    expect(link).toHaveAttribute("href", `#${fullName.id}`);

    await user.click(link);
    expect(fullName).toHaveFocus();
  });

  it("opens a collapsed item with an error and links to its field", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(editFirstJob());
    const start = within(firstJob()).getByRole("group", { name: "Start" });
    await user.selectOptions(
      within(start).getByRole("combobox", { name: "Month" }),
      "",
    );
    await user.click(within(firstJob()).getByRole("button", { name: "Done" }));

    await user.click(saveButton());

    const month = within(
      within(firstJob()).getByRole("group", { name: "Start" }),
    ).getByRole("combobox", { name: "Month" });
    expect(month).toHaveAccessibleDescription(
      expect.stringContaining(en.validation.date),
    );
    await user.click(
      screen.getByRole("link", {
        name: `Experience 1, Start: ${en.validation.date}`,
      }),
    );
    expect(month).toHaveFocus();
  });

  it("shows field errors the server returns", async () => {
    const user = userEvent.setup();
    save.mockResolvedValue({
      ok: false,
      fieldErrors: { "content.contact.email": "validation.email" },
    });
    renderForm();

    await user.click(saveButton());

    expect(textbox("Email")).toHaveAccessibleDescription(en.validation.email);
    expect(screen.getByRole("alert")).toHaveFocus();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows an error code from the server as a message", async () => {
    const user = userEvent.setup();
    save.mockResolvedValue({
      ok: false,
      code: "invalid_input",
      fieldErrors: {},
    });
    renderForm();

    await user.click(saveButton());

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(en.errors.invalid_input);
    expect(alert).toHaveFocus();
    expect(
      await screen.findByRole("button", { name: "Save profile" }),
    ).toBeEnabled();
  });

  it("shows the generic error when the request fails", async () => {
    const user = userEvent.setup();
    save.mockRejectedValue(new Error("network"));
    renderForm();

    await user.click(saveButton());

    expect(screen.getByRole("alert")).toHaveTextContent(en.errors.unknown);
  });
});

describe("ReviewForm — save", () => {
  it("sends the form with the pending file and goes to Profiles", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.clear(textbox("Tagline"));
    await user.type(textbox("Tagline"), "Frontend dev");

    await user.click(saveButton());

    expect(save).toHaveBeenCalledTimes(1);
    const { content, ...rest } = savedForm();
    expect(rest).toEqual({
      name: "Frontend",
      tagline: "Frontend dev",
      pendingFileKey: PENDING_KEY,
      sourceFileName: "Jane CV.pdf",
    });
    // Unchanged, with every id kept (the summary's is always s1).
    expect(ensureIds(content)).toEqual(jane());
    expect(push).toHaveBeenCalledWith("/profiles");
  });

  it("sends the profile id when editing", async () => {
    const user = userEvent.setup();
    const id = "3f2b8c1e-9d4a-4f6b-8a2c-1e5d7b9c0a12";
    renderForm({ upload: false, profileId: id });

    await user.click(saveButton());

    const { content, ...rest } = savedForm();
    expect(rest).toEqual({
      profileId: id,
      name: "Frontend",
      tagline: "React + Next.js",
    });
    expect(ensureIds(content)).toEqual(jane());
  });

  it("saves once for a double submit", async () => {
    let resolve: (
      value: Awaited<ReturnType<typeof saveProfile>>,
    ) => void = () => {};
    save.mockReturnValue(new Promise((r) => (resolve = r)));
    renderForm();
    const form = saveButton().closest("form");

    act(() => {
      form?.requestSubmit();
      form?.requestSubmit();
    });

    expect(save).toHaveBeenCalledTimes(1);
    expect(button("Saving…")).toBeDisabled();
    await act(async () => resolve({ ok: true, id: "x" }));
  });

  it("offers Upload a different CV with the name as typed", async () => {
    const user = userEvent.setup();
    const onUploadDifferent = vi.fn();
    renderForm({ onUploadDifferent });
    await user.type(textbox("Profile name"), " 2");

    await user.click(button("Upload a different CV"));

    expect(onUploadDifferent).toHaveBeenCalledWith("Frontend 2");
    expect(save).not.toHaveBeenCalled();
  });

  it("puts Save profile first, then Upload a different CV", () => {
    renderForm({ onUploadDifferent: vi.fn() });

    expect(
      saveButton().compareDocumentPosition(button("Upload a different CV")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("is translated", () => {
    renderForm({ locale: "pt-BR" });
    expect(button("Salvar perfil")).toBeInTheDocument();
    expect(textbox("Descrição curta")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Habilidades" }),
    ).toBeInTheDocument();
  });
});
