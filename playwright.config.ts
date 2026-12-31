import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { defineConfig, devices } from "@playwright/test";

import { assertTestDatabase } from "./tests/helpers/test-database";

// End-to-end tests: the built app on port 3100 against the test database,
// with Claude replaced by tests/e2e/mock-anthropic.ts on port 4010. Neither
// port is the dev server's, and a server already listening is never reused.
// Only the two database URLs are taken from .env, and only when not already
// set: the real Anthropic key there never reaches the runner, the mock or
// the workers. Without a .env file (CI) both come from the environment.
const DB_VARIABLES = ["DATABASE_URL", "DATABASE_URL_TEST"] as const;
if (existsSync(".env")) {
  const file = parseEnv(readFileSync(".env", "utf8"));
  for (const name of DB_VARIABLES) {
    // Assigning undefined to process.env would store the string "undefined".
    if (file[name] !== undefined) process.env[name] ??= file[name];
  }
}
// A key set in the shell is dropped too; the app gets test-key below.
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
const testUrl = process.env.DATABASE_URL_TEST;
assertTestDatabase(testUrl, process.env.DATABASE_URL);

const APP_PORT = 3100;
const MOCK_PORT = 4010;
const APP_URL = `http://127.0.0.1:${APP_PORT}`;
const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}`;
const START_COMMAND = `npm run start -- -p ${APP_PORT} -H 127.0.0.1`;

export default defineConfig({
  testDir: "tests/e2e",
  // One database and one storage folder for every spec: one test at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  // A streamed answer takes a few seconds (see mock-anthropic.ts).
  expect: { timeout: 15_000 },
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never" }]]
    : [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: APP_URL,
    locale: "en-US",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/e2e/mock-anthropic.ts ${MOCK_PORT}`,
      url: `${MOCK_URL}/health`,
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
    },
    {
      // E2E_SKIP_BUILD=1 starts an app that is already built (the CI build
      // step); otherwise the app is built first.
      command: process.env.E2E_SKIP_BUILD
        ? START_COMMAND
        : `npm run build && ${START_COMMAND}`,
      // A static file: the database is only reset once both servers are up.
      url: `${APP_URL}/favicon.ico`,
      reuseExistingServer: false,
      timeout: 300_000,
      stdout: "ignore",
      stderr: "pipe",
      env: {
        DATABASE_URL: testUrl,
        ANTHROPIC_API_KEY: "test-key",
        ANTHROPIC_BASE_URL: MOCK_URL,
      },
    },
  ],
});
