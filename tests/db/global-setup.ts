import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

// Brings the test database up to the committed migrations before the DB
// tests run; each test then truncates the tables it uses. `migrate deploy`
// never drops data or the schema. vitest.db.config.mts has already checked
// that DATABASE_URL_TEST is set and differs from DATABASE_URL, so the app
// database is never touched.
export default function setup(): void {
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) throw new Error("DATABASE_URL_TEST must be set");
  process.env.DATABASE_URL = testUrl;

  const prismaCli = createRequire(import.meta.url).resolve(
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
}
