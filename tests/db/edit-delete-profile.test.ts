import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { POST as analyze } from "@/app/api/profiles/analyze/route";
import { deleteProfile, saveProfile } from "@/app/actions/profiles";
import { GenerationSchema } from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";
import type { SavedCvSnapshot } from "@/core/schemas/snapshot";
import { AnalyzeEventSchema } from "@/core/schemas/stream";
import type { StreamJson } from "@/server/ai/client";
import { db } from "@/server/db/client";
import * as cvs from "@/server/db/cvs";
import * as profiles from "@/server/db/profiles";
import { resetEnvCache } from "@/server/env";
import { createFileStore } from "@/server/files";

import { toExtraction } from "../helpers/extraction";
import { fakeStreamJson } from "../helpers/fake-claude";
import janeJson from "../fixtures/jane-example.profile.json";
import nurseJson from "../fixtures/nurse.profile.json";
import nurseEn from "../fixtures/generations/nurse-en.json";
import { clearTables } from "./helpers";

// The actions and the analyze route build their own file store and Claude
// client; these point them at a temp folder and a fake Claude, and can make
// removing a file fail.
const h = vi.hoisted(() => ({
  root: "",
  failRemove: false,
  removed: [] as string[],
  streamJson: undefined as StreamJson | undefined,
}));
vi.mock("@/server/files", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/files")>();
  return {
    ...original,
    createFileStore: () => {
      const store = original.createFileStore(h.root);
      return {
        ...store,
        remove: (key: string) => {
          h.removed.push(key);
          return h.failRemove
            ? Promise.reject(new Error(`EBUSY ${key}`))
            : store.remove(key);
        },
      };
    },
  };
});
vi.mock("@/server/ai/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/ai/client")>()),
  createStreamJson: (): StreamJson => (request) => {
    if (h.streamJson === undefined) throw new Error("no fake Claude set");
    return h.streamJson(request);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: vi.fn((): never => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

const jane = (): ProfileContent => ProfileContentSchema.parse(janeJson);
const nurse = (): ProfileContent => ProfileContentSchema.parse(nurseJson);
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const NURSE_FILE = "nurse-example-cv.pdf";

let tmp: string;
let files: ReturnType<typeof createFileStore>;

const exists = (file: string) =>
  fs.access(file).then(
    () => true,
    () => false,
  );
const storedPath = (key: string) => path.join(h.root, key);
const pendingNames = () =>
  fs.readdir(path.join(h.root, "pending")).catch(() => [] as string[]);

/** A saved profile with a stored CV file `<id>.<ext>` holding `text`. */
async function savedProfile(
  name: string,
  content: ProfileContent,
  text: string | null,
  ext: "pdf" | "docx" = "docx",
): Promise<string> {
  const { id } = await profiles.create({ name, tagline: "", content });
  if (text !== null) {
    const key = await files.savePending(new TextEncoder().encode(text), ext);
    await files.promote(key, id, null);
    await profiles.setSourceFile(id, {
      sourceFileName: `old.${ext}`,
      sourceFileKey: `${id}.${ext}`,
      sourceMimeType: "application/octet-stream",
    });
  }
  return id;
}

function nurseSnapshot(): SavedCvSnapshot {
  return {
    profile: nurse(),
    profileName: "Nursing",
    generation: GenerationSchema.parse(nurseEn),
    ats: {
      total: 88,
      label: "strong",
      keywords: { score: 90, matched: 9, total: 10, missing: ["Triage"] },
      sections: { score: 100, missing: [] },
      format: { score: 100, failed: [] },
    },
    rewritten: [],
    requirementsSummary: { met: 4, partial: 1, missing: 0 },
  };
}

/** Runs the action and returns the error it ends with (redirect throws). */
async function settle(run: Promise<unknown>): Promise<unknown> {
  try {
    await run;
  } catch (error) {
    return error;
  }
  return undefined;
}

beforeEach(async () => {
  await clearTables();
  vi.clearAllMocks();
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tailor-cv-delete-"));
  h.root = path.join(tmp, "uploads");
  h.failRemove = false;
  h.removed = [];
  h.streamJson = undefined;
  files = createFileStore(h.root);
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetEnvCache();
  await fs.rm(tmp, { recursive: true, force: true });
});

afterAll(() => db.$disconnect());

describe("Upload a different CV from edit", () => {
  it("leaves the stored file and the row as they were until Save, then replaces the file", async () => {
    const id = await savedProfile("Nursing", nurse(), "old nurse CV", "docx");
    const before = await profiles.get(id);
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    resetEnvCache();
    h.streamJson = fakeStreamJson([
      { text: JSON.stringify(toExtraction(nurse(), "Emergency nursing")) },
    ]);

    // The analysis of the new CV, as the wizard runs it from edit mode.
    const pdf = new Uint8Array(
      await fs.readFile(path.resolve("tests/fixtures/files", NURSE_FILE)),
    );
    const form = new FormData();
    form.set("file", new File([pdf], NURSE_FILE, { type: "application/pdf" }));
    const response = await analyze(
      new Request("http://localhost/api/profiles/analyze", {
        method: "POST",
        body: form,
      }),
    );
    const lines = (await response.text()).trim().split("\n");
    const result = AnalyzeEventSchema.parse(JSON.parse(lines.at(-1) ?? ""));
    if (result.type !== "result") throw new Error(`got ${result.type}`);

    // Analyzed and reviewed, not saved: nothing about the profile changed.
    expect(await profiles.get(id)).toEqual(before);
    expect(await fs.readFile(storedPath(`${id}.docx`), "utf8")).toBe(
      "old nurse CV",
    );
    expect(await exists(storedPath(`${id}.pdf`))).toBe(false);
    expect(await pendingNames()).toEqual([result.pendingFileKey]);

    const saved = await saveProfile({
      profileId: id,
      name: "Nursing",
      tagline: result.tagline,
      content: result.content,
      pendingFileKey: result.pendingFileKey,
      sourceFileName: result.sourceFileName,
    });

    expect(saved).toEqual({ ok: true, id });
    expect(await profiles.get(id)).toMatchObject({
      name: "Nursing",
      tagline: "Emergency nursing",
      sourceFileName: NURSE_FILE,
      sourceFileKey: `${id}.pdf`,
    });
    expect(new Uint8Array(await fs.readFile(storedPath(`${id}.pdf`)))).toEqual(
      pdf,
    );
    expect(await exists(storedPath(`${id}.docx`))).toBe(false);
    expect(await pendingNames()).toEqual([]);
    expect(await db.profile.count()).toBe(1);
  });
});

describe("deleteProfile", () => {
  it("deletes the row and its stored file, then redirects to Profiles", async () => {
    const id = await savedProfile("Nursing", nurse(), "nurse CV", "pdf");

    const error = await settle(deleteProfile(id));

    expect(error).toEqual(new Error("NEXT_REDIRECT"));
    expect(await profiles.get(id)).toBeNull();
    expect(await exists(storedPath(`${id}.pdf`))).toBe(false);
    expect(revalidatePath).toHaveBeenCalledWith("/profiles");
    expect(redirect).toHaveBeenCalledWith("/profiles", "replace");
  });

  it("keeps the profile's saved CVs, unlinked and with their snapshot", async () => {
    const id = await savedProfile("Nursing", nurse(), "nurse CV", "pdf");
    const snapshot = nurseSnapshot();
    const { id: cvId } = await cvs.create({
      profileId: id,
      jobDescription: "We are hiring a registered nurse. ".repeat(4),
      snapshot,
    });

    await settle(deleteProfile(id));

    const cv = await cvs.get(cvId);
    expect(cv).toMatchObject({
      profileId: null,
      profileName: "Nursing",
      snapshot,
    });
    expect(await db.tailoredCv.count()).toBe(1);
  });

  it("removes only the file recorded for that profile, by its exact key", async () => {
    const id = await savedProfile("Nursing", nurse(), "nurse CV", "pdf");
    const other = await savedProfile("Frontend", jane(), "Jane's CV", "pdf");
    // A file with the same name but another extension, not recorded anywhere.
    await fs.writeFile(storedPath(`${id}.docx`), "stray");

    await settle(deleteProfile(id));

    expect(h.removed).toEqual([`${id}.pdf`]);
    expect(await exists(storedPath(`${id}.docx`))).toBe(true);
    expect(await fs.readFile(storedPath(`${other}.pdf`), "utf8")).toBe(
      "Jane's CV",
    );
    expect(await profiles.get(other)).not.toBeNull();
  });

  it("deletes a profile that has no stored file", async () => {
    const id = await savedProfile("Frontend", jane(), null);

    const error = await settle(deleteProfile(id));

    expect(error).toEqual(new Error("NEXT_REDIRECT"));
    expect(await profiles.get(id)).toBeNull();
    expect(h.removed).toEqual([]);
  });

  it("still deletes the profile when the file cannot be removed, logging no content", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await savedProfile("Nursing", nurse(), "nurse CV", "pdf");
    h.failRemove = true;

    const error = await settle(deleteProfile(id));

    expect(error).toEqual(new Error("NEXT_REDIRECT"));
    expect(await profiles.get(id)).toBeNull();
    expect(log).toHaveBeenCalledWith(
      "deleteProfile: file removal failed (Error)",
    );
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain(id);
    expect(logged).not.toContain("EBUSY");
    expect(logged).not.toContain(nurse().contact.fullName);
  });

  it("never removes a recorded key that is not the profile's own", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await savedProfile("Nursing", nurse(), null);
    const other = await savedProfile("Frontend", jane(), "Jane's CV", "pdf");
    await db.profile.update({
      where: { id },
      data: { sourceFileKey: `${other}.pdf` },
    });

    await settle(deleteProfile(id));

    expect(await profiles.get(id)).toBeNull();
    expect(h.removed).toEqual([]);
    expect(await exists(storedPath(`${other}.pdf`))).toBe(true);
  });

  it.each([["not-a-uuid"], ["../../.env"], [""]])(
    "refuses %j as not_found and changes nothing",
    async (badId) => {
      const id = await savedProfile("Nursing", nurse(), "nurse CV", "pdf");

      await expect(deleteProfile(badId)).rejects.toMatchObject({
        name: "AppError",
        code: "not_found",
      });
      expect(await profiles.get(id)).not.toBeNull();
      expect(await exists(storedPath(`${id}.pdf`))).toBe(true);
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it("treats a profile already gone as deleted and goes to Profiles", async () => {
    const id = await savedProfile("Nursing", nurse(), "nurse CV", "pdf");

    const error = await settle(deleteProfile(UNKNOWN_ID));

    expect(error).toEqual(new Error("NEXT_REDIRECT"));
    expect(redirect).toHaveBeenCalledWith("/profiles", "replace");
    expect(await profiles.get(id)).not.toBeNull();
    expect(h.removed).toEqual([]);
  });
});
