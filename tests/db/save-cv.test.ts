import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { saveCv } from "@/app/actions/cvs";
import type { Generation } from "@/core/schemas/ai";
import type { ProfileContent } from "@/core/schemas/profile";
import { evaluateGeneration } from "@/server/ai/generate";
import { db } from "@/server/db/client";
import * as profiles from "@/server/db/profiles";

import {
  JOB_DESCRIPTION,
  NURSE_JOB_DESCRIPTION,
  frontendEn,
  jane,
  nurse,
  nurseEn,
} from "../helpers/cv-result";
import { clearTables } from "./helpers";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

// Lets a test act between the action's profile check and its insert, as a
// delete in another tab would.
const hooks = vi.hoisted(() => ({
  afterGet: null as null | (() => Promise<void>),
}));
vi.mock("@/server/db/profiles", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/server/db/profiles")>();
  return {
    ...original,
    get: async (id: string) => {
      const profile = await original.get(id);
      await hooks.afterGet?.();
      return profile;
    },
  };
});

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

async function createProfile(
  name: string,
  content: ProfileContent,
): Promise<string> {
  const { id } = await profiles.create({ name, tagline: "", content });
  return id;
}

const rowCount = () => db.tailoredCv.count();

beforeEach(async () => {
  await clearTables();
  hooks.afterGet = null;
  vi.mocked(redirect).mockReset();
  vi.mocked(revalidatePath).mockReset();
});

afterAll(() => db.$disconnect());

describe("saveCv", () => {
  it("stores the snapshot and its columns, then goes to the saved CV", async () => {
    const profileId = await createProfile("Frontend", jane());
    const generation = frontendEn();

    await saveCv({ profileId, jobDescription: JOB_DESCRIPTION, generation });

    const rows = await db.tailoredCv.findMany();
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    const { violations, ...evaluation } = evaluateGeneration(
      jane(),
      generation,
    );
    expect(violations).toEqual([]);
    expect(row).toMatchObject({
      profileId,
      profileName: "Frontend",
      jobTitle: "Frontend Developer",
      company: "Acme Labs",
      location: "Remote · EU",
      language: "en",
      jobDescription: JOB_DESCRIPTION,
      atsScore: evaluation.ats.total,
    });
    expect(row.snapshot).toEqual({
      profile: jane(),
      profileName: "Frontend",
      generation,
      ...evaluation,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/cvs");
    expect(redirect).toHaveBeenCalledWith(`/cvs/${row.id}`);
  });

  it("saves a nursing CV the same way", async () => {
    const profileId = await createProfile("Nursing", nurse());

    await saveCv({
      profileId,
      jobDescription: NURSE_JOB_DESCRIPTION,
      generation: nurseEn(),
    });

    const row = await db.tailoredCv.findFirstOrThrow();
    expect(row.jobTitle).toBe("Registered Nurse, Medical-Surgical");
    expect(row.profileName).toBe("Nursing");
  });

  it("stores the job details as edited in the results", async () => {
    const profileId = await createProfile("Frontend", jane());
    const original = frontendEn();
    const generation: Generation = {
      ...original,
      job: {
        ...original.job,
        title: "Senior Frontend Developer",
        company: null,
        location: "Lisbon",
      },
    };

    await saveCv({ profileId, jobDescription: JOB_DESCRIPTION, generation });

    const row = await db.tailoredCv.findFirstOrThrow();
    expect(row).toMatchObject({
      jobTitle: "Senior Frontend Developer",
      company: null,
      location: "Lisbon",
    });
    expect(row.snapshot).toMatchObject({ generation: { job: generation.job } });
  });

  it("refuses with profile_missing when the profile was deleted after generating", async () => {
    const profileId = await createProfile("Frontend", jane());
    await profiles.remove(profileId);

    const result = await saveCv({
      profileId,
      jobDescription: JOB_DESCRIPTION,
      generation: frontendEn(),
    });

    expect(result).toEqual({ ok: false, code: "profile_missing" });
    expect(await rowCount()).toBe(0);
    expect(redirect).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses with profile_missing when the profile goes during the save", async () => {
    const profileId = await createProfile("Frontend", jane());
    hooks.afterGet = async () => {
      await profiles.remove(profileId);
    };

    const result = await saveCv({
      profileId,
      jobDescription: JOB_DESCRIPTION,
      generation: frontendEn(),
    });

    expect(result).toEqual({ ok: false, code: "profile_missing" });
    expect(await rowCount()).toBe(0);
  });

  it("refuses with profile_changed when a cited fact was edited out", async () => {
    const content = jane();
    const edited: ProfileContent = {
      ...content,
      experience: content.experience.map((job) => ({
        ...job,
        bullets: job.bullets.map((bullet) =>
          bullet.id === "e1b2"
            ? { ...bullet, text: "Moved data fetching to the server" }
            : bullet,
        ),
      })),
    };
    const profileId = await createProfile("Frontend", edited);

    const result = await saveCv({
      profileId,
      jobDescription: JOB_DESCRIPTION,
      generation: frontendEn(),
    });

    expect(result).toEqual({ ok: false, code: "profile_changed" });
    expect(await rowCount()).toBe(0);
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([
    ["a profile id that is not a UUID", { profileId: "nope" }],
    ["a job description under 50 characters", { jobDescription: "short" }],
    ["a generation of the wrong shape", { generation: { job: {} } }],
  ])("refuses %s with invalid_input", async (_name, change) => {
    const result = await saveCv({
      profileId: UNKNOWN_ID,
      jobDescription: JOB_DESCRIPTION,
      generation: frontendEn(),
      ...change,
    } as Parameters<typeof saveCv>[0]);

    expect(result).toEqual({ ok: false, code: "invalid_input" });
    expect(await rowCount()).toBe(0);
  });
});
