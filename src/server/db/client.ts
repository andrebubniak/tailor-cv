import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/server/env";

// One client per process. In development Next.js re-evaluates modules on
// every change, so the client is kept on globalThis to avoid new pools.
const globalForDb = globalThis as { tailorCvDb?: PrismaClient };

function createClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: getEnv().DATABASE_URL });
  return new PrismaClient({ adapter });
}

export const db = globalForDb.tailorCvDb ?? createClient();

if (process.env.NODE_ENV !== "production") globalForDb.tailorCvDb = db;
