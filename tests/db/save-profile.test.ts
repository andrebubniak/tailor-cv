import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { revalidatePath } from "next/cache";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { saveProfile } from "@/app/actions/profiles";
import {
  ProfileContentSchema,
  type ProfileContent,
  type ProfileContentInput,
  type ProfileForm,
} from "@/core/schemas/profile";
import { db } from "@/server/db/client";
import * as profiles from "@/server/db/profiles";
import { createFileStore } from "@/server/files";

import janeJson from "../fixtures/jane-example.profile.json";
import nurseJson from "../fixtures/nurse.profile.json";
import { clearTables } from "./helpers";

// The action builds its own file store; this one points it at a temp folder
// and can make the move fail, as a full disk would.
const storage = vi.hoisted(() => ({
  root: "",
  failPromote: false,
  failPendingCheck: false,
}));
vi.mock("@/server/files", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/files")>();
  return {
    ...original,
    createFileStore: () => {
      const store = original.createFileStore(storage.root);
      return {
        ...store,
        hasPending: (key: string) =>
          storage.failPendingCheck
            ? Promise.reject(new Error("EACCES"))
            : store.hasPending(key),
        promote: (...args: Parameters<typeof store.promote>) =>
          storage.failPromote
            ? Promise.reject(new Error("disk full"))
            : store.promote(...args),
      };
    },
  };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const jane = (): ProfileContent => ProfileContentSchema.parse(janeJson);
const nurse = (): ProfileContent => ProfileContentSchema.parse(nurseJson);
const MISSING_KEY = "00000000-0000-4000-8000-000000000000.pdf";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

let tmp: string;
let files: ReturnType<typeof createFileStore>;

const exists = (file: string) =>
  fs.access(file).then(
    () => true,
    () => false,
  );
const pendingPath = (key: string) => path.join(storage.root, "pending", key);
const storedPath = (key: string) => path.join(storage.root, key);
const upload = (text: string, kind: "pdf" | "docx" = "pdf") =>
  files.savePending(new TextEncoder().encode(text), kind);
const profileCount = () => db.profile.count();

function form(overrides: Partial<ProfileForm> = {}): ProfileForm {
  return {
    name: "Frontend",
    tagline: "React + Next.js",
    content: jane(),
    ...overrides,
  };
}

beforeEach(async () => {
  await clearTables();
  vi.clearAllMocks();
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tailor-cv-save-"));
  storage.root = path.join(tmp, "uploads");
  storage.failPromote = false;
  storage.failPendingCheck = false;
  files = createFileStore(storage.root);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(tmp, { recursive: true, force: true });
});

afterAll(() => db.$disconnect());

describe("saveProfile — new profile", () => {
  it("creates the profile and moves the pending file to its final name", async () => {
    const key = await upload("Jane's CV");

    const result = await saveProfile(
      form({ pendingFileKey: key, sourceFileName: "Jane Example CV.pdf" }),
    );

    expect(result).toEqual({ ok: true, id: expect.any(String) });
    if (!result.ok) return;
    const stored = await profiles.get(result.id);
    expect(stored).toMatchObject({
      name: "Frontend",
      tagline: "React + Next.js",
      content: jane(),
      sourceFileName: "Jane Example CV.pdf",
      sourceFileKey: `${result.id}.pdf`,
    });
    expect(await exists(pendingPath(key))).toBe(false);
    expect(await fs.readFile(storedPath(`${result.id}.pdf`), "utf8")).toBe(
      "Jane's CV",
    );
    expect(
      (await db.profile.findUnique({ where: { id: result.id } }))
        ?.sourceMimeType,
    ).toBe("application/pdf");
    expect(revalidatePath).toHaveBeenCalledWith("/profiles");
  });

  it("saves a profile from any field, without a file", async () => {
    const result = await saveProfile(
      form({
        name: "Ward nurse",
        tagline: "Registered nurse",
        content: nurse(),
      }),
    );
    if (!result.ok) throw new Error("not saved");
    expect(await profiles.get(result.id)).toMatchObject({
      content: nurse(),
      sourceFileKey: null,
      sourceFileName: null,
    });
  });

  it("assigns ids to new items and keeps the existing ones", async () => {
    const content: ProfileContentInput = jane();
    content.skills.push({ name: "Docker" });
    content.experience[0]!.bullets.push({ text: "Mentored two interns" });

    const result = await saveProfile(form({ content }));
    if (!result.ok) throw new Error("not saved");

    const stored = (await profiles.get(result.id))!.content;
    expect(stored.skills.at(-1)).toEqual({ id: "k9", name: "Docker" });
    expect(stored.experience[0]!.bullets.at(-1)?.id).toBe("e1b4");
    expect(stored.experience[1]!.id).toBe("e2");
  });

  it("keeps the gaps of an imported CV: unknown start, end and years", async () => {
    const content: ProfileContentInput = jane();
    content.experience[0]!.start = null;
    content.experience[1]!.end = "";
    content.education[0]!.startYear = null;

    const result = await saveProfile(form({ content }));
    if (!result.ok) throw new Error("not saved");

    const stored = (await profiles.get(result.id))!.content;
    expect(stored.experience[0]!.start).toBeNull();
    expect(stored.experience[1]!.end).toBe("");
    expect(stored.education[0]!.startYear).toBeNull();
  });

  it("returns field errors as message keys and saves nothing", async () => {
    const key = await upload("Jane's CV");
    const content = jane();
    content.contact.email = "jane-at-example";

    const result = await saveProfile(form({ content, pendingFileKey: key }));

    expect(result).toEqual({
      ok: false,
      fieldErrors: { "content.contact.email": "validation.email" },
    });
    expect(JSON.stringify(result)).not.toContain("jane-at-example");
    expect(await profileCount()).toBe(0);
    expect(await exists(pendingPath(key))).toBe(true);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["a path", "../../.env"],
    ["a well-formed key with no file", MISSING_KEY],
    ["a key with another extension", MISSING_KEY.replace(".pdf", ".txt")],
  ])("refuses %s as pendingFileKey with invalid_input", async (_, key) => {
    const result = await saveProfile(form({ pendingFileKey: key }));

    expect(result).toEqual({
      ok: false,
      code: "invalid_input",
      fieldErrors: {},
    });
    expect(await profileCount()).toBe(0);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["no name", undefined, "cv.pdf"],
    ["a blank name", "   ", "cv.pdf"],
    ["a Windows path", "C:\\fakepath\\Jane CV.pdf", "Jane CV.pdf"],
    ["a relative path", "../../uploads/jane.pdf", "jane.pdf"],
  ])(
    "stores %s as a plain file name, never the pending key",
    async (_, sourceFileName, stored) => {
      const key = await upload("Jane's CV");
      const result = await saveProfile(
        form({
          pendingFileKey: key,
          ...(sourceFileName !== undefined && { sourceFileName }),
        }),
      );
      if (!result.ok) throw new Error("not saved");
      expect((await profiles.get(result.id))?.sourceFileName).toBe(stored);
    },
  );

  it("returns unknown and saves nothing when the pending check fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const key = await upload("Jane's CV");
    storage.failPendingCheck = true;

    const result = await saveProfile(form({ pendingFileKey: key }));

    expect(result).toEqual({ ok: false, code: "unknown", fieldErrors: {} });
    expect(await profileCount()).toBe(0);
    expect(error).toHaveBeenCalledWith(
      "saveProfile: pending check failed (Error)",
    );
  });

  it("rolls the new profile back when the file cannot be moved", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const key = await upload("Jane's CV");
    storage.failPromote = true;

    const result = await saveProfile(form({ pendingFileKey: key }));

    expect(result).toEqual({ ok: false, code: "unknown", fieldErrors: {} });
    expect(await profileCount()).toBe(0);
    // Still pending, so Save can be tried again.
    expect(await exists(pendingPath(key))).toBe(true);
    expect(revalidatePath).not.toHaveBeenCalled();
    // Logged without any profile content.
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/Jane|example\.com/);
  });

  it("reports a pending file that vanished before the move as invalid_input", async () => {
    const key = await upload("Jane's CV");
    vi.spyOn(fs, "rename").mockRejectedValueOnce(
      Object.assign(new Error("gone"), { code: "ENOENT" }),
    );

    const result = await saveProfile(form({ pendingFileKey: key }));

    expect(result).toEqual({
      ok: false,
      code: "invalid_input",
      fieldErrors: {},
    });
    expect(await profileCount()).toBe(0);
  });
});

describe("saveProfile — existing profile", () => {
  async function existing(withFile: "docx" | "pdf" | null = null) {
    const { id } = await profiles.create({
      name: "Frontend",
      tagline: "React",
      content: jane(),
    });
    if (withFile) {
      const key = await upload("old CV", withFile);
      await files.promote(key, id, null);
      await profiles.setSourceFile(id, {
        sourceFileName: `old.${withFile}`,
        sourceFileKey: `${id}.${withFile}`,
        sourceMimeType: "application/octet-stream",
      });
    }
    return id;
  }

  it("updates name, tagline and content and keeps the stored file", async () => {
    const id = await existing("docx");
    const content = jane();
    content.summary.text = "Updated summary";

    const result = await saveProfile(
      form({ profileId: id, name: "Web", tagline: "", content }),
    );

    expect(result).toEqual({ ok: true, id });
    expect(await profiles.get(id)).toMatchObject({
      name: "Web",
      tagline: "",
      content,
      sourceFileName: "old.docx",
      sourceFileKey: `${id}.docx`,
    });
    expect(await exists(storedPath(`${id}.docx`))).toBe(true);
    expect(await profileCount()).toBe(1);
    expect(revalidatePath).toHaveBeenCalledWith("/profiles");
  });

  it("replaces the stored file only on save, removing the previous one after the move", async () => {
    const id = await existing("docx");
    const key = await upload("new CV", "pdf");

    const result = await saveProfile(
      form({ profileId: id, pendingFileKey: key, sourceFileName: "new.pdf" }),
    );

    expect(result).toEqual({ ok: true, id });
    expect(await profiles.get(id)).toMatchObject({
      sourceFileName: "new.pdf",
      sourceFileKey: `${id}.pdf`,
    });
    expect(await fs.readFile(storedPath(`${id}.pdf`), "utf8")).toBe("new CV");
    expect(await exists(storedPath(`${id}.docx`))).toBe(false);
  });

  it("keeps the previous file name when a new upload comes without one", async () => {
    const id = await existing("docx");
    const key = await upload("new CV", "pdf");

    const result = await saveProfile(
      form({ profileId: id, pendingFileKey: key }),
    );

    expect(result).toEqual({ ok: true, id });
    expect(await profiles.get(id)).toMatchObject({
      sourceFileName: "old.docx",
      sourceFileKey: `${id}.pdf`,
    });
  });

  it("restores the previous profile when the new file cannot be moved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await existing("docx");
    const before = await profiles.get(id);
    const key = await upload("new CV", "pdf");
    storage.failPromote = true;

    const result = await saveProfile(
      form({ profileId: id, name: "Changed", pendingFileKey: key }),
    );

    expect(result).toEqual({ ok: false, code: "unknown", fieldErrors: {} });
    expect(await profiles.get(id)).toMatchObject({
      name: before!.name,
      tagline: before!.tagline,
      content: before!.content,
      sourceFileKey: `${id}.docx`,
    });
    expect(await exists(storedPath(`${id}.docx`))).toBe(true);
    expect(await exists(pendingPath(key))).toBe(true);
  });

  it("returns not_found for a profile that no longer exists", async () => {
    const result = await saveProfile(form({ profileId: UNKNOWN_ID }));

    expect(result).toEqual({ ok: false, code: "not_found", fieldErrors: {} });
    expect(await profileCount()).toBe(0);
  });

  it("does not let a pending key from the form touch another profile's file", async () => {
    const id = await existing("pdf");
    const result = await saveProfile(form({ pendingFileKey: `${id}.pdf` }));
    expect(result).toEqual({
      ok: false,
      code: "invalid_input",
      fieldErrors: {},
    });
    expect(await exists(storedPath(`${id}.pdf`))).toBe(true);
    expect(await profileCount()).toBe(1);
  });
});

it("returns an error for input that is not a form, without throwing", async () => {
  await expect(saveProfile(null as unknown as ProfileForm)).resolves.toEqual({
    ok: false,
    fieldErrors: { "": "validation.invalid" },
  });
});
