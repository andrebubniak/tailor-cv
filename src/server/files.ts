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
const UUID_SOURCE =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID = new RegExp(`^${UUID_SOURCE}$`);
// A stored file is named after its profile: <profile uuid>.<ext>.
const FINAL_KEY = new RegExp(`^${UUID_SOURCE}\\.(pdf|docx)$`);

const PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function check(value: string, pattern: RegExp): void {
  if (!pattern.test(value)) throw new AppError("invalid_input");
}

const hasCode = (error: unknown, ...codes: string[]) =>
  codes.includes((error as NodeJS.ErrnoException).code ?? "");

// Windows can refuse to rename over an existing file. The old file is then set
// aside under a backup name, and put back if the move still fails.
async function move(from: string, to: string): Promise<void> {
  try {
    await fs.rename(from, to);
  } catch (error) {
    if (!hasCode(error, "EPERM", "EEXIST")) throw error;
    const backup = `${to}.bak-${crypto.randomUUID()}`;
    try {
      await fs.rename(to, backup);
    } catch (backupError) {
      // No old file, so it was not what blocked the move.
      if (hasCode(backupError, "ENOENT")) throw error;
      throw backupError;
    }
    try {
      await fs.rename(from, to);
    } catch (retryError) {
      await fs.rename(backup, to);
      throw retryError;
    }
    // The move is done; a leftover backup is harmless.
    await fs.rm(backup, { force: true }).catch(() => {});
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

    /** Deletes a pending upload, e.g. when its analysis failed. */
    async removePending(key: string): Promise<void> {
      check(key, PENDING_KEY);
      await fs.rm(path.join(pendingDir, key), { force: true });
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

    /** Whether `key` is well formed and names a file waiting in pending/. */
    async hasPending(key: string): Promise<boolean> {
      if (!PENDING_KEY.test(key)) return false;
      try {
        return (await fs.lstat(path.join(pendingDir, key))).isFile();
      } catch (error) {
        if (hasCode(error, "ENOENT", "ENOTDIR")) return false;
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
      if (previousKey !== null) {
        check(previousKey, FINAL_KEY);
        if (!previousKey.startsWith(`${profileId}.`)) {
          throw new AppError("invalid_input");
        }
      }

      const finalKey = `${profileId}${path.extname(key)}`;
      try {
        await move(path.join(pendingDir, key), path.join(root, finalKey));
      } catch (error) {
        if (hasCode(error, "ENOENT")) throw new AppError("invalid_input");
        throw error;
      }
      if (previousKey !== null && previousKey !== finalKey) {
        // Best effort: the new file is already in place.
        await remove(previousKey).catch(() => {});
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
          const stats = await fs.lstat(file);
          if (!stats.isFile()) continue;
          if (now - stats.mtimeMs <= PENDING_MAX_AGE_MS) continue;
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
