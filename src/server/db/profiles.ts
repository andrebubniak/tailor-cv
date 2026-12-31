import "server-only";

import { z } from "zod";

import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";
import { db } from "@/server/db/client";
import { rethrowNotFound } from "@/server/db/not-found";

// Profiles. `content` is Zod-parsed on every read and write, so a
// malformed row is a loud error, never a silent `any`.

export type ProfileSummary = {
  id: string;
  name: string;
  tagline: string;
  skillNames: string[];
  skillCount: number;
  updatedAt: Date;
};

export type StoredProfile = {
  id: string;
  name: string;
  tagline: string;
  content: ProfileContent;
  sourceFileName: string | null;
  sourceFileKey: string | null;
  updatedAt: Date;
};

const ProfileWriteSchema = z.object({
  name: z.string().trim().min(1).max(60),
  tagline: z.string().trim().max(60),
  content: ProfileContentSchema,
  sourceFileName: z.string().max(255).optional(),
  sourceFileKey: z.string().max(64).optional(),
  sourceMimeType: z.string().max(100).optional(),
});
export type ProfileWrite = z.input<typeof ProfileWriteSchema>;

export async function list(): Promise<ProfileSummary[]> {
  const rows = await db.profile.findMany({
    select: {
      id: true,
      name: true,
      tagline: true,
      content: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: "desc" },
  });
  return rows.map(({ content, ...row }) => {
    const { skills } = ProfileContentSchema.parse(content);
    return {
      id: row.id,
      name: row.name,
      tagline: row.tagline,
      skillNames: skills.map((skill) => skill.name),
      skillCount: skills.length,
      updatedAt: row.updatedAt,
    };
  });
}

export async function get(id: string): Promise<StoredProfile | null> {
  const row = await db.profile.findUnique({ where: { id } });
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline,
    content: ProfileContentSchema.parse(row.content),
    sourceFileName: row.sourceFileName,
    sourceFileKey: row.sourceFileKey,
    updatedAt: row.updatedAt,
  };
}

export async function create(data: ProfileWrite): Promise<{ id: string }> {
  const valid = ProfileWriteSchema.parse(data);
  return db.profile.create({ data: valid, select: { id: true } });
}

/** Replaces name, tagline and content; file fields left out are kept. */
export async function update(id: string, data: ProfileWrite): Promise<void> {
  const valid = ProfileWriteSchema.parse(data);
  await db.profile
    .update({ where: { id }, data: valid, select: { id: true } })
    .catch(rethrowNotFound);
}

const SourceFileSchema = ProfileWriteSchema.pick({
  sourceFileName: true,
  sourceFileKey: true,
  sourceMimeType: true,
}).required();
export type SourceFile = z.input<typeof SourceFileSchema>;

/** Records the stored CV file of a profile, once it is in place. */
export async function setSourceFile(
  id: string,
  file: SourceFile,
): Promise<void> {
  const valid = SourceFileSchema.parse(file);
  await db.profile
    .update({ where: { id }, data: valid, select: { id: true } })
    .catch(rethrowNotFound);
}

/** Deletes the profile; its saved CVs stay, with profileId set to null. */
export async function remove(
  id: string,
): Promise<{ sourceFileKey: string | null }> {
  return db.profile
    .delete({ where: { id }, select: { sourceFileKey: true } })
    .catch(rethrowNotFound);
}
