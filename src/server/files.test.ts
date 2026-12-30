import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFileStore, PENDING_KEY } from "./files";

const PROFILE_ID = "3f2b8c1a-9d4e-4f6a-b7c2-1e5d8a0f4b93";
const MISSING_KEY = "00000000-0000-4000-8000-000000000000.pdf";
const HOUR = 60 * 60 * 1000;
const invalidInput = { name: "AppError", code: "invalid_input" };
const bytes = (text: string) => new TextEncoder().encode(text);

// A temp directory per test: the real storage folder is never touched.
let tmp: string;
let root: string;
let store: ReturnType<typeof createFileStore>;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tailor-cv-files-"));
  root = path.join(tmp, "uploads");
  store = createFileStore(root);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(tmp, { recursive: true, force: true });
});

const pendingPath = (key: string) => path.join(root, "pending", key);
const finalPath = (key: string) => path.join(root, key);
const exists = (file: string) =>
  fs.access(file).then(
    () => true,
    () => false,
  );
const text = (file: string) => fs.readFile(file, "utf8");

describe("savePending and readPending", () => {
  it.each(["pdf", "docx"] as const)(
    "stores a %s under pending/ with a random name",
    async (kind) => {
      const key = await store.savePending(bytes("Jane Example"), kind);

      expect(key).toMatch(PENDING_KEY);
      expect(key.endsWith(`.${kind}`)).toBe(true);
      expect(await text(pendingPath(key))).toBe("Jane Example");
      expect(await store.readPending(key)).toEqual(bytes("Jane Example"));
    },
  );

  it.each([
    "../../.env",
    `../${MISSING_KEY}`,
    `pending/${MISSING_KEY}`,
    MISSING_KEY.replace(".pdf", ".txt"),
    "",
  ])("refuses the key %j", async (key) => {
    await expect(store.readPending(key)).rejects.toMatchObject(invalidInput);
  });

  it("refuses a well-formed key with no file", async () => {
    await expect(store.readPending(MISSING_KEY)).rejects.toMatchObject(
      invalidInput,
    );
  });
});

describe("promote", () => {
  it("moves the pending file to the profile's name", async () => {
    const key = await store.savePending(bytes("first"), "pdf");

    const finalKey = await store.promote(key, PROFILE_ID, null);

    expect(finalKey).toBe(`${PROFILE_ID}.pdf`);
    expect(await text(finalPath(finalKey))).toBe("first");
    expect(await exists(pendingPath(key))).toBe(false);
  });

  it("deletes the previous file when the extension changes", async () => {
    const old = await store.promote(
      await store.savePending(bytes("old"), "docx"),
      PROFILE_ID,
      null,
    );

    const finalKey = await store.promote(
      await store.savePending(bytes("new"), "pdf"),
      PROFILE_ID,
      old,
    );

    expect(await text(finalPath(finalKey))).toBe("new");
    expect(await exists(finalPath(old))).toBe(false);
  });

  it("overwrites the previous file when the extension is the same", async () => {
    const old = await store.promote(
      await store.savePending(bytes("old"), "pdf"),
      PROFILE_ID,
      null,
    );

    const finalKey = await store.promote(
      await store.savePending(bytes("new"), "pdf"),
      PROFILE_ID,
      old,
    );

    expect(finalKey).toBe(old);
    expect(await text(finalPath(finalKey))).toBe("new");
  });

  it("removes the target and retries when Windows refuses to replace it", async () => {
    const old = await store.promote(
      await store.savePending(bytes("old"), "pdf"),
      PROFILE_ID,
      null,
    );
    const key = await store.savePending(bytes("new"), "pdf");
    const rename = vi
      .spyOn(fs, "rename")
      .mockRejectedValueOnce(
        Object.assign(new Error("locked"), { code: "EPERM" }),
      );

    await store.promote(key, PROFILE_ID, old);

    expect(rename).toHaveBeenCalledTimes(2);
    expect(await text(finalPath(old))).toBe("new");
  });

  it("keeps the previous file when the pending one is missing", async () => {
    const old = await store.promote(
      await store.savePending(bytes("old"), "pdf"),
      PROFILE_ID,
      null,
    );

    await expect(
      store.promote(MISSING_KEY, PROFILE_ID, old),
    ).rejects.toMatchObject(invalidInput);
    expect(await text(finalPath(old))).toBe("old");
  });

  it.each([
    ["a pending key with a path", `../${MISSING_KEY}`, PROFILE_ID, null],
    ["a profile id with a path", null, "../../etc", null],
    ["a profile id that is not a uuid", null, "-".repeat(36), null],
    ["a previous key with a path", null, PROFILE_ID, "../x.pdf"],
    ["an empty previous key", null, PROFILE_ID, ""],
  ])("refuses %s", async (_case, badKey, profileId, previousKey) => {
    const key = await store.savePending(bytes("kept"), "pdf");

    await expect(
      store.promote(badKey ?? key, profileId, previousKey),
    ).rejects.toMatchObject(invalidInput);
    expect(await text(pendingPath(key))).toBe("kept");
  });
});

describe("remove", () => {
  it("deletes a stored file", async () => {
    const finalKey = await store.promote(
      await store.savePending(bytes("x"), "pdf"),
      PROFILE_ID,
      null,
    );

    await store.remove(finalKey);

    expect(await exists(finalPath(finalKey))).toBe(false);
  });

  it("ignores a missing file", async () => {
    await expect(store.remove(MISSING_KEY)).resolves.toBeUndefined();
  });

  it("refuses a path and leaves the file there alone", async () => {
    await fs.mkdir(root);
    const outside = path.join(tmp, "x.pdf");
    await fs.writeFile(outside, "outside");

    await expect(store.remove("../x.pdf")).rejects.toMatchObject(invalidInput);
    expect(await text(outside)).toBe("outside");
  });
});

describe("cleanupPending", () => {
  const now = Date.UTC(2026, 0, 15, 12);
  const age = (file: string, ms: number) => {
    const then = new Date(now - ms);
    return fs.utimes(file, then, then);
  };

  it("deletes only the pending files older than 24 h", async () => {
    const stale = await store.savePending(bytes("stale"), "pdf");
    const fresh = await store.savePending(bytes("fresh"), "docx");
    await age(pendingPath(stale), 25 * HOUR);
    await age(pendingPath(fresh), HOUR);

    expect(await store.cleanupPending(now)).toBe(1);
    expect(await exists(pendingPath(stale))).toBe(false);
    expect(await exists(pendingPath(fresh))).toBe(true);
  });

  it("leaves files it did not name, and stored files", async () => {
    const finalKey = await store.promote(
      await store.savePending(bytes("x"), "pdf"),
      PROFILE_ID,
      null,
    );
    const stranger = pendingPath("notes.txt");
    await fs.writeFile(stranger, "not ours");
    await age(stranger, 25 * HOUR);
    await age(finalPath(finalKey), 25 * HOUR);

    expect(await store.cleanupPending(now)).toBe(0);
    expect(await exists(stranger)).toBe(true);
    expect(await exists(finalPath(finalKey))).toBe(true);
  });

  it("does nothing before the first upload", async () => {
    expect(await store.cleanupPending(now)).toBe(0);
  });
});
