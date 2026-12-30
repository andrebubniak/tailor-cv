import "server-only";

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { AppError } from "@/core/errors";
import type { UploadKind } from "@/core/files";

// Uploaded CVs on local disk (see README: Privacy). A new upload waits in
// pending/ until its profile is saved. Every key is checked against a strict
// pattern before it becomes part of a path.

export const PENDING_KEY = /^[0-9a-f-]{36}\.(pdf|docx)$/;
// A stored file is named after its profile: <profile uuid>.<ext>.
const FINAL_KEY = /^[0-9a-f-]{36}\.(pdf|docx)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function check(value: string, pattern: RegExp): void {
  if (!pattern.test(value)) throw new AppError("invalid_input");
}

const hasCode = (error: unknown, ...codes: string[]) =>
  codes.includes((error as NodeJS.ErrnoException).code ?? "");

// Windows can refuse to rename over an existing file. The target is removed
// only then, so a missing source never costs the old file.
async function move(from: string, to: string): Promise<void> {
  try {
    await fs.rename(from, to);
  } catch (error) {
    if (!hasCode(error, "EPERM", "EEXIST")) throw error;
    await fs.rm(to, { force: true });
    await fs.rename(from, to);
  }
}

export function createFileStore(
  root = path.join(process.cwd(), "storage", "uploads"),
) {
  const pendingDir = path.join(root, "pending");
  const remove = async (finalKey: string): Promise<void> => {
    check(finalKey, FINAL_KEY);
    await fs.rm(path.join(root, finalKey), { force: true });
  };

  return {
    async savePending(data: Uint8Array, kind: UploadKind): Promise<string> {
      const key = `${crypto.randomUUID()}.${kind}`;
      await fs.mkdir(pendingDir, { recursive: true });
      await fs.writeFile(path.join(pendingDir, key), data);
      return key;
    },

    async readPending(key: string): Promise<Uint8Array> {
      check(key, PENDING_KEY);
      try {
        return new Uint8Array(await fs.readFile(path.join(pendingDir, key)));
      } catch (error) {
        if (hasCode(error, "ENOENT")) throw new AppError("invalid_input");
        throw error;
      }
    },

    async promote(
      key: string,
      profileId: string,
      previousKey: string | null,
    ): Promise<string> {
      check(key, PENDING_KEY);
      check(profileId, UUID);
      if (previousKey !== null) check(previousKey, FINAL_KEY);

      const finalKey = `${profileId}${path.extname(key)}`;
      try {
        await move(path.join(pendingDir, key), path.join(root, finalKey));
      } catch (error) {
        if (hasCode(error, "ENOENT")) throw new AppError("invalid_input");
        throw error;
      }
      if (previousKey !== null && previousKey !== finalKey) {
        await remove(previousKey);
      }
      return finalKey;
    },

    remove,

    async cleanupPending(now = Date.now()): Promise<number> {
      let names: string[];
      try {
        names = await fs.readdir(pendingDir);
      } catch (error) {
        if (hasCode(error, "ENOENT")) return 0;
        throw error;
      }

      let deleted = 0;
      for (const name of names.filter((name) => PENDING_KEY.test(name))) {
        const file = path.join(pendingDir, name);
        try {
          const { mtimeMs } = await fs.stat(file);
          if (now - mtimeMs <= PENDING_MAX_AGE_MS) continue;
          await fs.unlink(file);
          deleted += 1;
        } catch (error) {
          // Saved or deleted since the listing.
          if (!hasCode(error, "ENOENT")) throw error;
        }
      }
      return deleted;
    },
  };
}
