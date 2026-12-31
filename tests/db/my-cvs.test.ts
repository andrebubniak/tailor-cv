import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteCv } from "@/app/actions/cvs";
import { GET as pdf } from "@/app/api/cvs/[id]/pdf/route";
import CvDetailPage from "@/app/cvs/[id]/page";
import { db } from "@/server/db/client";
import * as cvs from "@/server/db/cvs";
import * as profiles from "@/server/db/profiles";

import {
  JOB_DESCRIPTION,
  NURSE_JOB_DESCRIPTION,
  jane,
  janeResult,
  nurse,
  nurseResult,
  snapshotOf,
} from "../helpers/cv-result";
import { clearTables, pause } from "./helpers";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: vi.fn((): never => {
    throw new Error("NEXT_REDIRECT");
  }),
  notFound: vi.fn((): never => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

// Lets a test make the delete itself fail, as a lost connection would.
const hooks = vi.hoisted(() => ({ removeError: null as Error | null }));
vi.mock("@/server/db/cvs", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/db/cvs")>();
  return {
    ...original,
    remove: async (id: string) => {
      if (hooks.removeError !== null) throw hooks.removeError;
      return original.remove(id);
    },
  };
});

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

/** A saved CV from a real profile: Jane's frontend CV or the nurse's. */
async function savedCv(who: "jane" | "nurse"): Promise<{
  id: string;
  profileId: string;
}> {
  const [name, content, result, jobDescription] =
    who === "jane"
      ? (["Frontend", jane(), janeResult(), JOB_DESCRIPTION] as const)
      : (["Nursing", nurse(), nurseResult(), NURSE_JOB_DESCRIPTION] as const);
  const { id: profileId } = await profiles.create({
    name,
    tagline: "",
    content,
  });
  const { id } = await cvs.create({
    profileId,
    jobDescription,
    snapshot: snapshotOf(result, content),
  });
  return { id, profileId };
}

/** Runs the action and returns the error it ends with (redirect throws). */
async function settle(run: Promise<unknown>): Promise<unknown> {
  try {
    await run;
  } catch (error) {
    return error;
  }
  return undefined;
}

const page = (id: string) => CvDetailPage({ params: Promise.resolve({ id }) });

beforeEach(async () => {
  await clearTables();
  vi.clearAllMocks();
  hooks.removeError = null;
});

afterAll(() => db.$disconnect());

describe("My CVs list", () => {
  it("lists saved CVs newest first, with their card columns", async () => {
    const first = await savedCv("jane");
    await pause(5);
    const second = await savedCv("nurse");

    const list = await cvs.list();

    expect(list.map((cv) => cv.id)).toEqual([second.id, first.id]);
    expect(list[0]).toMatchObject({
      jobTitle: "Registered Nurse, Medical-Surgical",
      company: "Riverside Example Medical Center",
      location: "Springfield",
      profileName: "Nursing",
    });
    expect(list[1]).toMatchObject({
      jobTitle: "Frontend Developer",
      company: "Acme Labs",
      location: "Remote · EU",
      profileName: "Frontend",
    });
  });
});

describe("CV detail page", () => {
  it("loads a saved CV whose profile was deleted, and its PDF still downloads", async () => {
    const { id, profileId } = await savedCv("nurse");
    await profiles.remove(profileId);

    const element = await page(id);

    expect(element.props).toMatchObject({
      cvId: id,
      snapshot: { profileName: "Nursing", profile: nurse() },
    });
    expect(element.props.createdAt).toBeInstanceOf(Date);
    const response = await pdf(
      new Request(`http://localhost/api/cvs/${id}/pdf`),
      {
        params: Promise.resolve({ id }),
      },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
  });

  it("is not found for an unknown id or one that is not a UUID", async () => {
    await savedCv("jane");

    await expect(page(UNKNOWN_ID)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(page("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledTimes(2);
  });
});

describe("deleteCv", () => {
  it("deletes the row, refreshes My CVs and replaces the page with it", async () => {
    const kept = await savedCv("jane");
    const { id, profileId } = await savedCv("nurse");

    const error = await settle(deleteCv(id));

    expect(error).toMatchObject({ message: "NEXT_REDIRECT" });
    expect(await cvs.get(id)).toBeNull();
    expect((await cvs.list()).map((cv) => cv.id)).toEqual([kept.id]);
    // The profile it came from is untouched.
    expect(await profiles.get(profileId)).toMatchObject({ name: "Nursing" });
    expect(revalidatePath).toHaveBeenCalledWith("/cvs");
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/cvs", "replace");
    expect(vi.mocked(revalidatePath).mock.invocationCallOrder[0]!).toBeLessThan(
      vi.mocked(redirect).mock.invocationCallOrder[0]!,
    );
  });

  it("deletes a CV whose profile was already deleted", async () => {
    const { id, profileId } = await savedCv("jane");
    await profiles.remove(profileId);

    await settle(deleteCv(id));

    expect(await db.tailoredCv.count()).toBe(0);
    expect(redirect).toHaveBeenCalledWith("/cvs", "replace");
  });

  it("counts a CV that is already gone as deleted", async () => {
    const kept = await savedCv("jane");

    const error = await settle(deleteCv(UNKNOWN_ID));

    expect(error).toMatchObject({ message: "NEXT_REDIRECT" });
    expect(redirect).toHaveBeenCalledWith("/cvs", "replace");
    expect((await cvs.list()).map((cv) => cv.id)).toEqual([kept.id]);
  });

  it.each(["not-a-uuid", "", "../profiles"])(
    "refuses an id that is not a UUID (%j) as not_found, deleting nothing",
    async (id) => {
      await savedCv("jane");

      await expect(deleteCv(id)).rejects.toMatchObject({
        name: "AppError",
        code: "not_found",
      });
      expect(await db.tailoredCv.count()).toBe(1);
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it("logs only the error's name when the database fails", async () => {
    const { id } = await savedCv("nurse");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    hooks.removeError = new Error(
      "connection lost while deleting Registered Nurse CV",
    );

    const error = await settle(deleteCv(id));

    expect(error).toMatchObject({ message: "deleteCv failed" });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "deleteCv: delete failed (Error)",
    );
    expect(redirect).not.toHaveBeenCalled();
    expect(await cvs.get(id)).not.toBeNull();
    log.mockRestore();
  });
});
