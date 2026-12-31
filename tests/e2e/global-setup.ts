import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";

import { assertTestDatabase } from "../helpers/test-database";
import { checkStorageUnchanged, snapshotStorage } from "./storage";

// Runs once, after both servers are up and before any test: brings the test
// database to the committed migrations. `migrate deploy` never drops data, so
// the specs never assume an empty database: each one checks only what it
// created, and deletes it through the app. playwright.config.ts has already
// loaded .env and checked the database; the check runs again here.
export default function globalSetup(): () => Promise<void> {
  const testUrl = process.env.DATABASE_URL_TEST;
  assertTestDatabase(testUrl, process.env.DATABASE_URL);

  const prismaCli = createRequire(join(process.cwd(), "package.json")).resolve(
    "prisma/build/index.js",
  );
  const result = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: testUrl },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    // Connection URLs carry the password, so they never reach the output.
    const output = `${result.stdout}${result.stderr}`.replace(
      /postgres(?:ql)?:\/\/\S*/g,
      "<database url>",
    );
    throw new Error(`prisma migrate deploy failed:\n${output}`);
  }

  // Uploads land in the same storage/ folder as the owner's own: every spec
  // deletes what it created through the app, and the run fails if any file
  // was added or removed.
  const before = snapshotStorage();
  return async () => checkStorageUnchanged(before);
}
