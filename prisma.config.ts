import { existsSync } from "node:fs";

import { defineConfig } from "prisma/config";

// Prisma 7 does not read .env itself. Variables already set (CI, the DB test
// setup) win, because process.loadEnvFile never overrides them.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Read directly rather than with env() so `prisma generate` (postinstall)
  // works on a machine without a database configured.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
