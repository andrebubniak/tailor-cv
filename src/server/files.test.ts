import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFileStore, PENDING_KEY } from "./files";

const PROFILE_ID = "3f2b8c1a-9d4e-4f6a-b7c2-1e5d8a0f4b93";
const MISSING_KEY = "00000000-0000-4000-8000-000000000000.pdf";
const OTHER_PROFILE_ID = "7a1c4e90-2b5d-4c38-8f61-d9e0a3b7c215";
const DASHES_KEY = `${"-".repeat(36)}.pdf`;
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
// Puts a file where a key would lead if it were not refused.
const plant = async (file: string) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, "planted");
};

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
  ])("refuses the key %j, even with a file there", async (key) => {
    const target = path.resolve(root, "pending", key);
    await plant(target);

    await expect(store.readPending(key)).rejects.toMatchObject(invalidInput);
    expect(await text(target)).toBe("planted");
  });

  it("refuses an empty key", async () => {
    await expect(store.readPending("")).rejects.toMatchObject(invalidInput);
  });

  it("refuses a well-formed key with no file", async () => {
    await expect(store.readPending(MISSING_KEY)).rejects.toMatchObject(
      invalidInput,
    );
  });
});

describe("removePending", () => {
  it("deletes only that pending upload", async () => {
    const key = await store.savePending(bytes("Jane Example"), "pdf");
    const other = await store.savePending(bytes("Maria Example"), "pdf");

    await store.removePending(key);

    expect(await exists(pendingPath(key))).toBe(false);
    expect(await text(pendingPath(other))).toBe("Maria Example");
    // Already gone is fine.
    await expect(store.removePending(key)).resolves.toBeUndefined();
  });

  it.each(["../../.env", `../${MISSING_KEY}`, ""])(
    "refuses the key %j, even with a file there",
    async (key) => {
      const target = path.resolve(root, "pending", key);
      if (key !== "") await plant(target);

      await expect(store.removePending(key)).rejects.toMatchObject(
        invalidInput,
      );
      if (key !== "") expect(await text(target)).toBe("planted");
    },
  );
});

describe("hasPending", () => {
  it("is true for a pending upload and false once it is gone", async () => {
    const key = await store.savePending(bytes("Jane Example"), "pdf");
    expect(await store.hasPending(key)).toBe(true);
    await fs.rm(pendingPath(key));
    expect(await store.hasPending(key)).toBe(false);
    expect(await store.hasPending(MISSING_KEY)).toBe(false);
  });

  it.each(["../../.env", `../${MISSING_KEY}`, "", DASHES_KEY.slice(1)])(
    "is false for the key %j, even with a file there",
    async (key) => {
      if (key !== "") await plant(path.resolve(root, "pending", key));
      expect(await store.hasPending(key)).toBe(false);
    },
  );

  it("is false for a folder with a pending name", async () => {
    await fs.mkdir(path.join(root, "pending", MISSING_KEY), {
      recursive: true,
    });
    expect(await store.hasPending(MISSING_KEY)).toBe(false);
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

  const stored = async (content: string) =>
    store.promote(
      await store.savePending(bytes(content), "pdf"),
      PROFILE_ID,
      null,
    );
  const locked = () =>
    Object.assign(new Error("locked"), { code: "EPERM" as const });

  it("sets the old file aside when Windows refuses to replace it", async () => {
    const old = await stored("old");
    const key = await store.savePending(bytes("new"), "pdf");
    const rename = vi.spyOn(fs, "rename").mockRejectedValueOnce(locked());

    await store.promote(key, PROFILE_ID, old);

    expect(rename).toHaveBeenCalledTimes(3);
    expect(await text(finalPath(old))).toBe("new");
    expect(await fs.readdir(root)).toEqual([old, "pending"].sort());
  });

  it("puts the old file back when the retry fails too", async () => {
    const old = await stored("old");
    const key = await store.savePending(bytes("new"), "pdf");
    const realRename = fs.rename;
    // Every move of the pending file fails; the backup and restore work.
    vi.spyOn(fs, "rename").mockImplementation(async (from, to) => {
      if (from === pendingPath(key)) throw locked();
      await realRename(from, to);
    });

    await expect(store.promote(key, PROFILE_ID, old)).rejects.toMatchObject({
      code: "EPERM",
    });
    expect(await text(finalPath(old))).toBe("old");
    expect(await text(pendingPath(key))).toBe("new");
    expect(await fs.readdir(root)).toEqual([old, "pending"].sort());
  });

  it("reports the lock when there is no old file to set aside", async () => {
    const key = await store.savePending(bytes("new"), "pdf");
    vi.spyOn(fs, "rename").mockRejectedValueOnce(locked());

    await expect(store.promote(key, PROFILE_ID, null)).rejects.toMatchObject({
      code: "EPERM",
    });
    expect(await text(pendingPath(key))).toBe("new");
  });

  it("succeeds when the previous file cannot be deleted", async () => {
    const previous = `${PROFILE_ID}.docx`;
    // A directory in its place makes the delete fail.
    await fs.mkdir(finalPath(previous), { recursive: true });
    const key = await store.savePending(bytes("new"), "pdf");

    const finalKey = await store.promote(key, PROFILE_ID, previous);

    expect(await text(finalPath(finalKey))).toBe("new");
  });

  it("refuses another profile's file as the previous one", async () => {
    const other = `${OTHER_PROFILE_ID}.pdf`;
    await plant(finalPath(other));
    const key = await store.savePending(bytes("kept"), "docx");

    await expect(store.promote(key, PROFILE_ID, other)).rejects.toMatchObject(
      invalidInput,
    );
    expect(await text(finalPath(other))).toBe("planted");
    expect(await text(pendingPath(key))).toBe("kept");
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

  it("refuses a pending key with a path, even with a file there", async () => {
    const key = `../${MISSING_KEY}`;
    const target = path.resolve(root, "pending", key);
    await plant(target);

    await expect(store.promote(key, PROFILE_ID, null)).rejects.toMatchObject(
      invalidInput,
    );
    expect(await text(target)).toBe("planted");
    expect(await exists(finalPath(`${PROFILE_ID}.pdf`))).toBe(false);
  });

  it.each([
    ["a profile id with a path", "../../etc", null],
    ["a profile id that is not a uuid", "-".repeat(36), null],
    ["a previous key with a path", PROFILE_ID, "../x.pdf"],
    ["a previous key that is not a uuid", PROFILE_ID, DASHES_KEY],
    ["an empty previous key", PROFILE_ID, ""],
  ])("refuses %s", async (_case, profileId, previousKey) => {
    const key = await store.savePending(bytes("kept"), "pdf");

    await expect(
      store.promote(key, profileId, previousKey),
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

  it("refuses a name that is not a uuid", async () => {
    await plant(finalPath(DASHES_KEY));

    await expect(store.remove(DASHES_KEY)).rejects.toMatchObject(invalidInput);
    expect(await text(finalPath(DASHES_KEY))).toBe("planted");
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

  it("skips anything that is not a regular file", async () => {
    const folder = pendingPath(MISSING_KEY);
    await fs.mkdir(folder, { recursive: true });
    await age(folder, 25 * HOUR);

    expect(await store.cleanupPending(now)).toBe(0);
    expect(await exists(folder)).toBe(true);
  });

  it("does nothing before the first upload", async () => {
    expect(await store.cleanupPending(now)).toBe(0);
  });
});
