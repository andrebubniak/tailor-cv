import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";

import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";
import { db } from "@/server/db/client";
import * as profiles from "@/server/db/profiles";

import janeJson from "../fixtures/jane-example.profile.json";
import nurseJson from "../fixtures/nurse.profile.json";
import { clearTables, pause } from "./helpers";

const jane = (): ProfileContent => ProfileContentSchema.parse(janeJson);
const nurse = (): ProfileContent => ProfileContentSchema.parse(nurseJson);

const notFound = { name: "AppError", code: "not_found" };

beforeEach(clearTables);
afterAll(() => db.$disconnect());

describe("profiles", () => {
  it("round-trips Jane Example through create and get", async () => {
    const { id } = await profiles.create({
      name: "Frontend",
      tagline: "React + Next.js",
      content: jane(),
      sourceFileName: "jane.pdf",
      sourceFileKey: "11111111-1111-4111-8111-111111111111.pdf",
      sourceMimeType: "application/pdf",
    });

    const stored = await profiles.get(id);
    expect(stored).toEqual({
      id,
      name: "Frontend",
      tagline: "React + Next.js",
      content: jane(),
      sourceFileName: "jane.pdf",
      sourceFileKey: "11111111-1111-4111-8111-111111111111.pdf",
      updatedAt: expect.any(Date),
    });
  });

  it("returns null for an unknown id", async () => {
    expect(
      await profiles.get("00000000-0000-4000-8000-000000000000"),
    ).toBeNull();
  });

  it("lists newest first with skill names in profile order", async () => {
    const first = await profiles.create({
      name: "Frontend",
      tagline: "",
      content: jane(),
    });
    await pause(5);
    const second = await profiles.create({
      name: "Ward nurse",
      tagline: "Med-surg",
      content: nurse(),
    });

    const list = await profiles.list();
    expect(list.map((profile) => profile.id)).toEqual([second.id, first.id]);
    expect(list[1]).toEqual({
      id: first.id,
      name: "Frontend",
      tagline: "",
      skillNames: jane().skills.map((skill) => skill.name),
      skillCount: jane().skills.length,
      updatedAt: expect.any(Date),
    });

    await pause(5);
    await profiles.update(first.id, {
      name: "Frontend",
      tagline: "",
      content: jane(),
    });
    const relisted = await profiles.list();
    expect(relisted.map((profile) => profile.id)).toEqual([
      first.id,
      second.id,
    ]);
  });

  it("updates fields and keeps the file fields that are not given", async () => {
    const { id } = await profiles.create({
      name: "Frontend",
      tagline: "React",
      content: jane(),
      sourceFileName: "jane.pdf",
      sourceFileKey: "11111111-1111-4111-8111-111111111111.pdf",
      sourceMimeType: "application/pdf",
    });

    await profiles.update(id, {
      name: "Ward nurse",
      tagline: "Med-surg",
      content: nurse(),
    });
    expect(await profiles.get(id)).toMatchObject({
      name: "Ward nurse",
      content: nurse(),
      sourceFileName: "jane.pdf",
      sourceFileKey: "11111111-1111-4111-8111-111111111111.pdf",
    });

    await profiles.update(id, {
      name: "Ward nurse",
      tagline: "Med-surg",
      content: nurse(),
      sourceFileName: "maria.docx",
      sourceFileKey: "22222222-2222-4222-8222-222222222222.docx",
      sourceMimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    expect(await profiles.get(id)).toMatchObject({
      sourceFileName: "maria.docx",
      sourceFileKey: "22222222-2222-4222-8222-222222222222.docx",
    });
  });

  it("refuses invalid content on create and update", async () => {
    const bad = jane();
    bad.contact.email = "not an email";
    await expect(
      profiles.create({ name: "Frontend", tagline: "", content: bad }),
    ).rejects.toBeInstanceOf(ZodError);

    const { id } = await profiles.create({
      name: "Frontend",
      tagline: "",
      content: jane(),
    });
    await expect(
      profiles.update(id, { name: "Frontend", tagline: "", content: bad }),
    ).rejects.toBeInstanceOf(ZodError);
    expect((await profiles.get(id))?.content).toEqual(jane());
  });

  it("trims the name and tagline before storing them", async () => {
    const { id } = await profiles.create({
      name: "  Frontend  ",
      tagline: "  React + Next.js ",
      content: jane(),
    });
    expect(await profiles.get(id)).toMatchObject({
      name: "Frontend",
      tagline: "React + Next.js",
    });

    await profiles.update(id, {
      name: " Ward nurse\n",
      tagline: "\tMed-surg ",
      content: jane(),
    });
    expect(await profiles.get(id)).toMatchObject({
      name: "Ward nurse",
      tagline: "Med-surg",
    });
    // 60 characters once trimmed fits the limit.
    await expect(
      profiles.create({
        name: ` ${"x".repeat(60)} `,
        tagline: "",
        content: jane(),
      }),
    ).resolves.toMatchObject({ id: expect.any(String) });
  });

  it("refuses a blank or over-long name", async () => {
    await expect(
      profiles.create({ name: "  ", tagline: "", content: jane() }),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      profiles.create({ name: "x".repeat(61), tagline: "", content: jane() }),
    ).rejects.toBeInstanceOf(ZodError);
  });

  it("throws when a stored row holds content that is not a profile", async () => {
    const id = "33333333-3333-4333-8333-333333333333";
    await db.$executeRaw`
      INSERT INTO "Profile" ("id", "name", "tagline", "content", "updatedAt")
      VALUES (${id}, 'Broken', '', '{"contact": 1}'::jsonb, NOW())`;

    await expect(profiles.get(id)).rejects.toBeInstanceOf(ZodError);
    await expect(profiles.list()).rejects.toBeInstanceOf(ZodError);
  });

  it("removes a profile and returns its file key", async () => {
    const { id } = await profiles.create({
      name: "Frontend",
      tagline: "",
      content: jane(),
      sourceFileKey: "11111111-1111-4111-8111-111111111111.pdf",
    });
    expect(await profiles.remove(id)).toEqual({
      sourceFileKey: "11111111-1111-4111-8111-111111111111.pdf",
    });
    expect(await profiles.get(id)).toBeNull();
  });

  it("reports not_found when updating or removing an unknown profile", async () => {
    const missing = "00000000-0000-4000-8000-000000000000";
    await expect(
      profiles.update(missing, { name: "x", tagline: "", content: jane() }),
    ).rejects.toMatchObject(notFound);
    await expect(profiles.remove(missing)).rejects.toMatchObject(notFound);
  });
});
