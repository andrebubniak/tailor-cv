import fs from "node:fs";
import path from "node:path";

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteProfile,
  saveProfile,
  type SaveProfileResult,
} from "@/app/actions/profiles";
import EditProfilePage from "@/app/profiles/[id]/page";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";
import { AnalyzeEventSchema } from "@/core/schemas/stream";
import * as profiles from "@/server/db/profiles";

import en from "../../../messages/en.json";
import ptBR from "../../../messages/pt-BR.json";
import janeJson from "../../../tests/fixtures/jane-example.profile.json";
import nurseJson from "../../../tests/fixtures/nurse.profile.json";

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  notFound: vi.fn((): never => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: nav.push }),
  notFound: nav.notFound,
}));
vi.mock("@/app/actions/profiles", () => ({
  saveProfile: vi.fn(async () => ({ ok: true, id: "saved-id" })),
  deleteProfile: vi.fn(async () => {}),
}));
vi.mock("@/server/db/profiles", () => ({ get: vi.fn() }));

const NURSE_ID = "3f2b8c1e-5d4a-4c7b-9e1f-2a6d8b0c4e71";
const JANE_ID = "7a9e2d4c-1b3f-4e5a-8c6d-0f2e4a6b8c9d";
const PDF_MIME = "application/pdf";
const NURSE_FILE = "nurse-example-cv.pdf";
const PENDING_KEY = "0f8fad5b-d9cb-469f-a165-70867728950e.pdf";

const nurse = (): ProfileContent => ProfileContentSchema.parse(nurseJson);
const jane = (): ProfileContent => ProfileContentSchema.parse(janeJson);

function stored(
  id: string,
  name: string,
  tagline: string,
  content: ProfileContent,
): profiles.StoredProfile {
  return {
    id,
    name,
    tagline,
    content,
    sourceFileName: "old-cv.pdf",
    sourceFileKey: `${id}.pdf`,
    updatedAt: new Date("2026-12-01T10:00:00Z"),
  };
}

const nurseProfile = () =>
  stored(NURSE_ID, "Nursing", "Medical-surgical and emergency care", nurse());

function withIntl(ui: ReactNode, locale: "en" | "pt-BR" = "en") {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "en" ? en : ptBR}
      timeZone="UTC"
    >
      {ui}
    </NextIntlClientProvider>
  );
}

/** Renders the edit page as Next would, for a stored profile. */
async function openEditPage(
  profile: profiles.StoredProfile | null = nurseProfile(),
  locale: "en" | "pt-BR" = "en",
  id = profile?.id ?? NURSE_ID,
) {
  vi.mocked(profiles.get).mockResolvedValue(profile);
  const page = await EditProfilePage({ params: Promise.resolve({ id }) });
  return render(withIntl(page, locale));
}

const nurseBytes = new Uint8Array(
  fs.readFileSync(path.resolve("tests/fixtures/files", NURSE_FILE)),
);
const nurseFile = () => new File([nurseBytes], NURSE_FILE, { type: PDF_MIME });
const setup = () => userEvent.setup({ applyAccept: false });
const textbox = (name: string) => screen.getByRole("textbox", { name });

/** A fetch whose NDJSON body the test writes line by line. */
function streamingFetch() {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const encoder = new TextEncoder();
  const fetchMock = vi.fn(async () => {
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    return new Response(body, {
      headers: { "Content-Type": "application/x-ndjson" },
    });
  });
  return {
    fetchMock,
    send(event: unknown) {
      controller?.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
    },
    end() {
      controller?.close();
    },
    ready: () => controller !== undefined,
  };
}

let stream: ReturnType<typeof streamingFetch>;

beforeEach(() => {
  vi.clearAllMocks();
  stream = streamingFetch();
  vi.stubGlobal("fetch", stream.fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Edit profile page", () => {
  it("opens on the review form, prefilled with the stored nurse profile", async () => {
    await openEditPage();

    expect(profiles.get).toHaveBeenCalledWith(NURSE_ID);
    expect(
      screen.getByRole("heading", { level: 1, name: "Edit profile" }),
    ).toBeInTheDocument();
    expect(textbox("Profile name")).toHaveValue("Nursing");
    expect(textbox("Tagline")).toHaveValue(
      "Medical-surgical and emergency care",
    );
    expect(textbox("Full name")).toHaveValue(nurse().contact.fullName);
    expect(textbox("Professional summary")).toHaveValue(nurse().summary.text);
    // Straight to the form: no steps, and no "We filled this from" banner.
    expect(screen.queryByText(/Step \d of 3/)).toBeNull();
    expect(screen.getByRole("link", { name: "Profiles" })).toHaveAttribute(
      "href",
      "/profiles",
    );
    expect(screen.queryByText(/We filled this from/)).toBeNull();
  });

  it("prefills Jane's profile just the same", async () => {
    await openEditPage(stored(JANE_ID, "Frontend", "React + Next.js", jane()));

    expect(textbox("Profile name")).toHaveValue("Frontend");
    expect(textbox("Tagline")).toHaveValue("React + Next.js");
    expect(textbox("Full name")).toHaveValue("Jane Example");
  });

  it("saves the edited profile under its id, without a new file", async () => {
    const user = setup();
    await openEditPage();

    await user.clear(textbox("Profile name"));
    await user.type(textbox("Profile name"), "ER nursing");
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect(saveProfile).toHaveBeenCalledOnce();
    const values = vi.mocked(saveProfile).mock.calls[0]?.[0];
    expect(values).toMatchObject({
      profileId: NURSE_ID,
      name: "ER nursing",
      tagline: "Medical-surgical and emergency care",
    });
    expect(values).not.toHaveProperty("pendingFileKey");
    expect(nav.push).toHaveBeenCalledWith("/profiles");
  });

  it("calls notFound for an id that does not exist", async () => {
    await expect(openEditPage(null, "en", NURSE_ID)).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    expect(nav.notFound).toHaveBeenCalled();
  });

  it.each([["not-a-uuid"], ["../../etc"], [`${NURSE_ID}x`]])(
    "calls notFound for %s, without asking the database",
    async (id) => {
      await expect(openEditPage(nurseProfile(), "en", id)).rejects.toThrow(
        "NEXT_NOT_FOUND",
      );
      expect(profiles.get).not.toHaveBeenCalled();
    },
  );

  it("is translated", async () => {
    await openEditPage(nurseProfile(), "pt-BR");
    expect(
      screen.getByRole("heading", { level: 1, name: "Editar perfil" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Perfis" })).toHaveAttribute(
      "href",
      "/profiles",
    );
    expect(
      screen.getByRole("button", { name: "Excluir perfil" }),
    ).toBeInTheDocument();
  });
});

describe("Edit profile — Upload a different CV", () => {
  async function toUpload(user: ReturnType<typeof setup>) {
    await openEditPage();
    await user.clear(textbox("Profile name"));
    await user.type(textbox("Profile name"), "ER nursing");
    await user.click(
      screen.getByRole("button", { name: "Upload a different CV" }),
    );
  }

  it("goes to the upload step, keeping the name as typed", async () => {
    const user = setup();
    await toUpload(user);

    expect(
      screen.getByRole("group", { name: "Step 1 of 3 · Upload" }),
    ).toHaveFocus();
    // Still the edit page: one h1, the same title.
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Edit profile" }),
    ).toBeInTheDocument();
    expect(textbox("Profile name")).toHaveValue("ER nursing");
    expect(screen.queryByRole("button", { name: "Delete profile" })).toBeNull();
  });

  it("Cancel goes back to the saved profile, as stored", async () => {
    const user = setup();
    await toUpload(user);

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      screen.getByRole("heading", { level: 1, name: "Edit profile" }),
    ).toHaveFocus();
    expect(textbox("Profile name")).toHaveValue("Nursing");
    expect(stream.fetchMock).not.toHaveBeenCalled();
  });

  it("analyzes the new CV and saves it under the same profile", async () => {
    const user = setup();
    await toUpload(user);

    await user.upload(screen.getByLabelText("Choose file"), nurseFile());
    await screen.findByText(NURSE_FILE);
    await user.click(screen.getByRole("button", { name: "Analyze CV" }));
    await waitFor(() => expect(stream.ready()).toBe(true));
    stream.send(
      AnalyzeEventSchema.parse({
        type: "result",
        tagline: "Emergency nursing",
        content: nurseJson,
        pendingFileKey: PENDING_KEY,
        sourceFileName: NURSE_FILE,
      }),
    );
    stream.end();

    expect(
      await screen.findByText(
        `We filled this from ${NURSE_FILE}. Check every field before saving.`,
      ),
    ).toBeInTheDocument();
    expect(textbox("Profile name")).toHaveValue("ER nursing");
    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect(saveProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        profileId: NURSE_ID,
        name: "ER nursing",
        tagline: "Emergency nursing",
        pendingFileKey: PENDING_KEY,
        sourceFileName: NURSE_FILE,
      }),
    );
  });
});

describe("Edit profile — Delete profile", () => {
  const dialog = () => screen.getByRole("dialog");

  it("opens a confirm dialog that names the profile and says saved CVs stay", async () => {
    const user = setup();
    await openEditPage();

    await user.click(screen.getByRole("button", { name: "Delete profile" }));

    expect(dialog()).toHaveAccessibleName("Delete “Nursing”?");
    expect(dialog()).toHaveAccessibleDescription(
      "The profile and the CV file you uploaded will be deleted. CVs you saved from it are kept.",
    );
    expect(
      within(dialog()).getByRole("button", { name: "Cancel" }),
    ).toHaveFocus();
  });

  it("names the stored name, not one typed but not saved", async () => {
    const user = setup();
    await openEditPage();

    await user.clear(textbox("Profile name"));
    await user.type(textbox("Profile name"), "Changed");
    await user.click(screen.getByRole("button", { name: "Delete profile" }));

    expect(dialog()).toHaveAccessibleName("Delete “Nursing”?");
  });

  it("deletes nothing when cancelled", async () => {
    const user = setup();
    await openEditPage();

    await user.click(screen.getByRole("button", { name: "Delete profile" }));
    await user.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    expect(deleteProfile).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Delete profile" }),
    ).toHaveFocus();
  });

  it("deletes the profile by id once confirmed", async () => {
    const user = setup();
    vi.mocked(deleteProfile).mockReturnValue(new Promise(() => {}));
    await openEditPage();

    await user.click(screen.getByRole("button", { name: "Delete profile" }));
    await user.click(within(dialog()).getByRole("button", { name: "Delete" }));

    expect(deleteProfile).toHaveBeenCalledExactlyOnceWith(NURSE_ID);
    // The action redirects to Profiles; until then, say what is happening.
    expect(await screen.findByRole("status")).toHaveTextContent("Deleting…");
  });

  const deleteTrigger = () =>
    screen.getByRole("button", { name: "Delete profile" });

  it("cannot be started while a save is running, and can after it fails", async () => {
    const user = setup();
    let finish: (value: SaveProfileResult) => void = () => {};
    vi.mocked(saveProfile).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await openEditPage();

    await user.click(screen.getByRole("button", { name: "Save profile" }));

    expect(deleteTrigger()).toBeDisabled();
    await user.click(deleteTrigger());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(deleteProfile).not.toHaveBeenCalled();

    finish({ ok: false, code: "unknown", fieldErrors: {} });
    await waitFor(() => expect(deleteTrigger()).toBeEnabled());
  });

  it("locks Save, Upload a different CV and itself while deleting", async () => {
    const user = setup();
    vi.mocked(deleteProfile).mockReturnValue(new Promise(() => {}));
    await openEditPage();

    await user.click(deleteTrigger());
    await user.click(within(dialog()).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteTrigger()).toBeDisabled());
    expect(screen.getByRole("button", { name: "Save profile" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Upload a different CV" }),
    ).toBeDisabled();
    await user.click(deleteTrigger());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(deleteProfile).toHaveBeenCalledOnce();
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("unlocks the form again when the delete fails", async () => {
    const user = setup();
    vi.mocked(deleteProfile).mockRejectedValue(new Error("db down"));
    await openEditPage();

    await user.click(deleteTrigger());
    await user.click(within(dialog()).getByRole("button", { name: "Delete" }));

    await screen.findByRole("alert");
    expect(deleteTrigger()).toBeEnabled();
    expect(screen.getByRole("button", { name: "Save profile" })).toBeEnabled();
  });

  it("shows an error when the delete fails", async () => {
    const user = setup();
    vi.mocked(deleteProfile).mockRejectedValue(new Error("db down"));
    await openEditPage();

    await user.click(screen.getByRole("button", { name: "Delete profile" }));
    await user.click(within(dialog()).getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      en.errors.unknown,
    );
    expect(screen.queryByText("db down")).toBeNull();
  });

  it("returns focus to the re-enabled Delete profile button when the delete fails", async () => {
    const user = setup();
    vi.mocked(deleteProfile).mockRejectedValue(new Error("db down"));
    await openEditPage();

    await user.click(deleteTrigger());
    await user.click(within(dialog()).getByRole("button", { name: "Delete" }));

    await screen.findByRole("alert");
    await waitFor(() => expect(deleteTrigger()).toHaveFocus());
    expect(deleteTrigger()).toBeEnabled();
  });

  it("is translated", async () => {
    const user = setup();
    await openEditPage(nurseProfile(), "pt-BR");

    await user.click(screen.getByRole("button", { name: "Excluir perfil" }));

    expect(dialog()).toHaveAccessibleName("Excluir “Nursing”?");
    expect(
      within(dialog()).getByRole("button", { name: "Excluir" }),
    ).toBeInTheDocument();
  });
});
