import { existsSync, readdirSync, rmdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

// The app keeps uploads in <cwd>/storage/uploads, a folder the owner uses too.
// The end-to-end run may only leave it as it found it.

const STORAGE = join(process.cwd(), "storage");

export type StorageSnapshot = {
  /** Paths relative to storage/, with "/" separators. */
  files: string[];
  directories: string[];
  /** When each file under uploads/pending/ was last written (ms). */
  pendingMtimes: Record<string, number>;
  takenAt: number;
};

const PENDING_PREFIX = "uploads/pending/";
// The app deletes pending uploads older than this on every analysis.
const PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function walk(dir: string, snapshot: StorageSnapshot): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const name = relative(STORAGE, path).split(sep).join("/");
    if (entry.isDirectory()) {
      snapshot.directories.push(name);
      walk(path, snapshot);
    } else {
      snapshot.files.push(name);
      if (name.startsWith(PENDING_PREFIX)) {
        snapshot.pendingMtimes[name] = statSync(path).mtimeMs;
      }
    }
  }
}

export function snapshotStorage(): StorageSnapshot {
  const snapshot: StorageSnapshot = {
    files: [],
    directories: [],
    pendingMtimes: {},
    takenAt: Date.now(),
  };
  if (existsSync(STORAGE)) {
    snapshot.directories.push("");
    walk(STORAGE, snapshot);
  }
  snapshot.files.sort();
  return snapshot;
}

/**
 * Throws if a file was added to or removed from storage/ since `before`.
 * Folders the run created (the app makes uploads/ and pending/ on first use)
 * are removed again, but only while they are empty.
 */
export function checkStorageUnchanged(before: StorageSnapshot): void {
  const after = snapshotStorage();
  const added = after.files.filter((file) => !before.files.includes(file));
  const gone = before.files.filter((file) => !after.files.includes(file));
  // The app's own clean-up of stale uploads, not something a spec did.
  const isStale = (file: string) => {
    const mtime = before.pendingMtimes[file];
    return mtime !== undefined && before.takenAt - mtime > PENDING_MAX_AGE_MS;
  };
  const expired = gone.filter(isStale);
  const removed = gone.filter((file) => !isStale(file));
  if (expired.length > 0) {
    console.log(
      [
        "Note: the app's 24-hour clean-up deleted these old pending uploads:",
        ...expired.map((file) => `  ${file}`),
      ].join("\n"),
    );
  }

  const created = after.directories
    .filter((dir) => !before.directories.includes(dir))
    // Deepest first, so a parent is empty by the time it is reached.
    .sort((a, b) => b.length - a.length);
  if (added.length === 0) {
    for (const dir of created) {
      const path = join(STORAGE, dir);
      if (statSync(path).isDirectory() && readdirSync(path).length === 0) {
        rmdirSync(path);
      }
    }
  }

  if (added.length > 0 || removed.length > 0) {
    throw new Error(
      [
        "The end-to-end run changed storage/:",
        ...added.map((file) => `  added   ${file}`),
        ...removed.map((file) => `  removed ${file}`),
      ].join("\n"),
    );
  }
}
