import { db } from "@/server/db/client";

export async function clearTables(): Promise<void> {
  await db.$executeRaw`TRUNCATE TABLE "TailoredCv", "Profile"`;
}

export const pause = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));
