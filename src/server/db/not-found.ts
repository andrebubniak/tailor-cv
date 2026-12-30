import "server-only";

import { AppError } from "@/core/errors";
import { Prisma } from "@/generated/prisma/client";

/** Turns Prisma's "record not found" (P2025) into AppError("not_found"). */
export function rethrowNotFound(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  ) {
    throw new AppError("not_found");
  }
  throw error;
}
