import { beforeEach, describe, expect, it, vi } from "vitest";

import backendPtJson from "../../../../../../tests/fixtures/generations/backend-pt.json";
import nurseEnJson from "../../../../../../tests/fixtures/generations/nurse-en.json";
import janeJson from "../../../../../../tests/fixtures/jane-example.profile.json";
import nurseJson from "../../../../../../tests/fixtures/nurse.profile.json";
import { pdfText } from "../../../../../../tests/helpers/pdf-text";

import { buildCvDocument, cvPlainText } from "@/core/cv-document";
import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";
import type { SavedCvSnapshot } from "@/core/schemas/snapshot";
import { evaluateGeneration } from "@/server/ai/generate";
import type { StoredCv } from "@/server/db/cvs";

import { GET } from "./route";

// The saved-CV lookup, swapped per test: no database. The profile module is
// mocked too, to show the PDF never reads the live profile.
const h = vi.hoisted(() => ({
  getCv: vi.fn<(id: string) => Promise<StoredCv | null>>(),
  getProfile: vi.fn(),
}));
vi.mock("@/server/db/cvs", () => ({ get: h.getCv }));
vi.mock("@/server/db/profiles", () => ({ get: h.getProfile }));

const jane: ProfileContent = ProfileContentSchema.parse(janeJson);
const nurse: ProfileContent = ProfileContentSchema.parse(nurseJson);
const backendPt: Generation = GenerationSchema.parse(backendPtJson);
const nurseEn: Generation = GenerationSchema.parse(nurseEnJson);

const CV_ID = "7d4c2b1a-0e9f-4a8b-8c7d-6e5f4a3b2c1d";

function storedCv(profile: ProfileContent, generation: Generation): StoredCv {
  const { violations, ...scores } = evaluateGeneration(profile, generation);
  expect(violations).toEqual([]);
  const snapshot: SavedCvSnapshot = {
    profile,
    profileName: "A profile",
    generation,
    ats: scores.ats,
    rewritten: scores.rewritten,
    requirementsSummary: scores.requirementsSummary,
  };
  return {
    id: CV_ID,
    // The profile was deleted after saving: the snapshot is all there is.
    profileId: null,
    profileName: "A profile",
    jobTitle: generation.job.title,
    company: generation.job.company,
    location: generation.job.location,
    language: generation.job.language,
    atsScore: scores.ats.total,
    jobDescription: "x".repeat(50),
    snapshot,
    createdAt: new Date("2026-01-01T00:00:00Z"),
  };
}

const get = (id: string) =>
  GET(new Request(`http://localhost/api/cvs/${id}/pdf`), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  h.getCv.mockReset();
  h.getProfile.mockReset();
});

describe("GET /api/cvs/[id]/pdf", () => {
  it("downloads a saved CV, built from its snapshot only", async () => {
    h.getCv.mockResolvedValue(storedCv(jane, backendPt));
    const response = await get(CV_ID);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''Jane%20Example%20-%20Desenvolvedora%20Backend%20-%20CV.pdf",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(h.getCv).toHaveBeenCalledWith(CV_ID);
    expect(h.getProfile).not.toHaveBeenCalled();

    const text = pdfText(new Uint8Array(await response.arrayBuffer()));
    expect(text).toContain("Experiência");
  });

  it("works for a job outside tech (nurse), with every CV line", async () => {
    const saved = storedCv(nurse, nurseEn);
    h.getCv.mockResolvedValue(saved);
    const response = await get(CV_ID);

    expect(response.status).toBe(200);
    const text = pdfText(new Uint8Array(await response.arrayBuffer()));
    const { profile, generation, rewritten } = saved.snapshot;
    const doc = buildCvDocument(profile, generation, rewritten);
    for (const line of cvPlainText(doc).split("\n")) {
      expect(text).toContain(line);
    }
  });

  it("answers 404 not_found for an unknown id", async () => {
    h.getCv.mockResolvedValue(null);
    const response = await get(CV_ID);

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("answers unknown, without details, when the lookup fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    h.getCv.mockRejectedValue(new Error("connection refused: secret details"));

    const response = await get(CV_ID);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "unknown" });
    error.mockRestore();
  });
});
