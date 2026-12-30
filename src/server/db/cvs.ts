import "server-only";

import { z } from "zod";

import { AppError } from "@/core/errors";
import {
  SavedCvSnapshotSchema,
  type SavedCvSnapshot,
} from "@/core/schemas/snapshot";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db/client";
import { rethrowNotFound } from "@/server/db/not-found";

// Saved tailored CVs (spec §7). The list columns (job title, company,
// location, language, ATS score, profile name) are copied from the snapshot,
// so they can never disagree with it. `snapshot` is Zod-parsed on every read
// and write.

export type CvSummary = {
  id: string;
  jobTitle: string;
  company: string | null;
  location: string | null;
  atsScore: number;
  profileName: string;
  createdAt: Date;
};

export type StoredCv = CvSummary & {
  profileId: string | null;
  jobDescription: string;
  language: string;
  snapshot: SavedCvSnapshot;
};

const CvWriteSchema = z.object({
  profileId: z.string().nullable(),
  jobDescription: z.string().min(50).max(20_000),
  snapshot: SavedCvSnapshotSchema,
});
export type CvWrite = z.input<typeof CvWriteSchema>;

const summarySelect = {
  id: true,
  jobTitle: true,
  company: true,
  location: true,
  atsScore: true,
  profileName: true,
  createdAt: true,
} as const;

export async function list(): Promise<CvSummary[]> {
  return db.tailoredCv.findMany({
    select: summarySelect,
    orderBy: { createdAt: "desc" },
  });
}

export async function get(id: string): Promise<StoredCv | null> {
  const row = await db.tailoredCv.findUnique({ where: { id } });
  if (!row) return null;
  return {
    id: row.id,
    profileId: row.profileId,
    profileName: row.profileName,
    jobTitle: row.jobTitle,
    company: row.company,
    location: row.location,
    language: row.language,
    atsScore: row.atsScore,
    jobDescription: row.jobDescription,
    snapshot: SavedCvSnapshotSchema.parse(row.snapshot),
    createdAt: row.createdAt,
  };
}

export async function create(data: CvWrite): Promise<{ id: string }> {
  const { profileId, jobDescription, snapshot } = CvWriteSchema.parse(data);
  const { job } = snapshot.generation;
  return db.tailoredCv
    .create({
      data: {
        profileId,
        profileName: snapshot.profileName,
        jobTitle: job.title,
        company: job.company,
        location: job.location,
        language: job.language,
        jobDescription,
        atsScore: snapshot.ats.total,
        snapshot,
      },
      select: { id: true },
    })
    .catch(rethrowProfileMissing);
}

// P2003: the profile was deleted between the caller's check and the insert.
function rethrowProfileMissing(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2003"
  ) {
    throw new AppError("profile_missing");
  }
  throw error;
}

export async function remove(id: string): Promise<void> {
  await db.tailoredCv
    .delete({ where: { id }, select: { id: true } })
    .catch(rethrowNotFound);
}
