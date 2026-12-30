import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// DB tests run against DATABASE_URL_TEST only. Variables already set (CI) win
// over .env, because process.loadEnvFile never overrides them.
if (existsSync(".env")) process.loadEnvFile(".env");
const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) throw new Error("DATABASE_URL_TEST must be set to run DB tests");
if (testUrl === process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL_TEST must differ from DATABASE_URL");
}

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "server-only": fileURLToPath(
        new URL("./tests/helpers/server-only.ts", import.meta.url),
      ),
    },
  },
  test: {
    name: "db",
    environment: "node",
    include: ["tests/db/**/*.test.ts"],
    globalSetup: ["./tests/db/global-setup.ts"],
    env: { DATABASE_URL: testUrl },
    // One database, so one worker and one file at a time.
    pool: "forks",
    maxWorkers: 1,
    fileParallelism: false,
  },
});
