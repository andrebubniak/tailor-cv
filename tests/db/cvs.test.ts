import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { GenerationSchema } from "@/core/schemas/ai";
import { ProfileContentSchema } from "@/core/schemas/profile";
import type { SavedCvSnapshot } from "@/core/schemas/snapshot";
import { db } from "@/server/db/client";
import * as cvs from "@/server/db/cvs";
import * as profiles from "@/server/db/profiles";

import janeJson from "../fixtures/jane-example.profile.json";
import nurseJson from "../fixtures/nurse.profile.json";
import backendPt from "../fixtures/generations/backend-pt.json";
import noCompany from "../fixtures/generations/no-company.json";
import nurseEn from "../fixtures/generations/nurse-en.json";
import { clearTables, pause } from "./helpers";

const JOB_DESCRIPTION = "We are hiring. ".repeat(10);

function snapshot(
  profileJson: unknown,
  profileName: string,
  generationJson: unknown,
  total: number,
): SavedCvSnapshot {
  return {
    profile: ProfileContentSchema.parse(profileJson),
    profileName,
    generation: GenerationSchema.parse(generationJson),
    ats: {
      total,
      label: total >= 85 ? "strong" : total >= 70 ? "good" : "needs_work",
      keywords: { score: 80, matched: 4, total: 5, missing: ["Docker"] },
      sections: { score: 100, missing: [] },
      format: { score: 100, failed: [] },
    },
    rewritten: ["cv.headline"],
    requirementsSummary: { met: 3, partial: 1, missing: 0 },
  };
}

async function janeProfile(): Promise<string> {
  const { id } = await profiles.create({
    name: "Backend",
    tagline: "Node",
    content: ProfileContentSchema.parse(janeJson),
  });
  return id;
}

beforeEach(clearTables);
afterAll(() => db.$disconnect());

describe("cvs", () => {
  it("round-trips a saved CV and fills the columns from the snapshot", async () => {
    const profileId = await janeProfile();
    const saved = snapshot(janeJson, "Backend", backendPt, 78);
    const { id } = await cvs.create({
      profileId,
      jobDescription: JOB_DESCRIPTION,
      snapshot: saved,
    });

    const job = saved.generation.job;
    expect(await cvs.get(id)).toEqual({
      id,
      profileId,
      profileName: "Backend",
      jobTitle: job.title,
      company: job.company,
      location: job.location,
      language: job.language,
      atsScore: 78,
      jobDescription: JOB_DESCRIPTION,
      snapshot: saved,
      createdAt: expect.any(Date),
    });
  });

  it("keeps a null company and location", async () => {
    const { id } = await cvs.create({
      profileId: null,
      jobDescription: JOB_DESCRIPTION,
      snapshot: snapshot(janeJson, "Backend", noCompany, 70),
    });
    expect(await cvs.get(id)).toMatchObject({
      company: null,
      location: null,
    });
  });

  it("returns null for an unknown id", async () => {
    expect(await cvs.get("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("lists newest first", async () => {
    const older = await cvs.create({
      profileId: null,
      jobDescription: JOB_DESCRIPTION,
      snapshot: snapshot(janeJson, "Backend", backendPt, 78),
    });
    await pause(5);
    const newer = await cvs.create({
      profileId: null,
      jobDescription: JOB_DESCRIPTION,
      snapshot: snapshot(nurseJson, "Ward nurse", nurseEn, 91),
    });

    const nurseJob = GenerationSchema.parse(nurseEn).job;
    const list = await cvs.list();
    expect(list.map((cv) => cv.id)).toEqual([newer.id, older.id]);
    expect(list[0]).toEqual({
      id: newer.id,
      jobTitle: nurseJob.title,
      company: nurseJob.company,
      location: nurseJob.location,
      atsScore: 91,
      profileName: "Ward nurse",
      createdAt: expect.any(Date),
    });
  });

  it("refuses an invalid snapshot", async () => {
    const bad = snapshot(janeJson, "Backend", backendPt, 78);
    bad.requirementsSummary.met = -1;
    await expect(
      cvs.create({
        profileId: null,
        jobDescription: JOB_DESCRIPTION,
        snapshot: bad,
      }),
    ).rejects.toBeInstanceOf(ZodError);
    expect(await cvs.list()).toEqual([]);
  });

  it("refuses a job description outside 50–20 000 characters", async () => {
    for (const jobDescription of ["too short", "x".repeat(20_001)]) {
      await expect(
        cvs.create({
          profileId: null,
          jobDescription,
          snapshot: snapshot(janeJson, "Backend", backendPt, 78),
        }),
      ).rejects.toBeInstanceOf(ZodError);
    }
  });

  it("throws when a stored row holds a snapshot that is not valid", async () => {
    const id = "44444444-4444-4444-8444-444444444444";
    await db.$executeRaw`
      INSERT INTO "TailoredCv" ("id", "profileName", "jobTitle", "language",
        "jobDescription", "atsScore", "snapshot")
      VALUES (${id}, 'Backend', 'Dev', 'en', ${JOB_DESCRIPTION}, 50,
        '{"ats": "high"}'::jsonb)`;

    await expect(cvs.get(id)).rejects.toBeInstanceOf(ZodError);
  });

  it("keeps a CV with profileId null and its profile name when the profile is deleted", async () => {
    const profileId = await janeProfile();
    const { id } = await cvs.create({
      profileId,
      jobDescription: JOB_DESCRIPTION,
      snapshot: snapshot(janeJson, "Backend", backendPt, 78),
    });

    await profiles.remove(profileId);

    expect(await cvs.get(id)).toMatchObject({
      profileId: null,
      profileName: "Backend",
    });
    expect((await cvs.list())[0]?.profileName).toBe("Backend");
  });

  it("reports profile_missing when the profile no longer exists", async () => {
    await expect(
      cvs.create({
        profileId: "00000000-0000-4000-8000-000000000000",
        jobDescription: JOB_DESCRIPTION,
        snapshot: snapshot(janeJson, "Backend", backendPt, 78),
      }),
    ).rejects.toMatchObject({ name: "AppError", code: "profile_missing" });
    expect(await cvs.list()).toEqual([]);
  });

  it("removes a CV", async () => {
    const { id } = await cvs.create({
      profileId: null,
      jobDescription: JOB_DESCRIPTION,
      snapshot: snapshot(janeJson, "Backend", backendPt, 78),
    });
    await cvs.remove(id);
    expect(await cvs.get(id)).toBeNull();
    await expect(cvs.remove(id)).rejects.toMatchObject({
      name: "AppError",
      code: "not_found",
    });
  });
});
