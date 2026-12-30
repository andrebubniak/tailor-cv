import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import frontendEnJson from "../../../../../tests/fixtures/generations/frontend-en.json";
import nurseEnJson from "../../../../../tests/fixtures/generations/nurse-en.json";
import janeJson from "../../../../../tests/fixtures/jane-example.profile.json";
import nurseJson from "../../../../../tests/fixtures/nurse.profile.json";
import { pdfText } from "../../../../../tests/helpers/pdf-text";

import { buildCvDocument, cvPlainText } from "@/core/cv-document";
import { detectRewritten } from "@/core/rewritten";
import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";
import { evaluateGeneration } from "@/server/ai/generate";
import type { StoredProfile } from "@/server/db/profiles";
import { resetEnvCache } from "@/server/env";

import { POST } from "./route";

// The profile lookup, swapped per test: no database.
const h = vi.hoisted(() => ({
  get: vi.fn<(id: string) => Promise<StoredProfile | null>>(),
}));
vi.mock("@/server/db/profiles", () => ({ get: h.get }));

const jane: ProfileContent = ProfileContentSchema.parse(janeJson);
const nurse: ProfileContent = ProfileContentSchema.parse(nurseJson);
const frontendEn: Generation = GenerationSchema.parse(frontendEnJson);
const nurseEn: Generation = GenerationSchema.parse(nurseEnJson);

const PROFILE_ID = "0b6f3c1e-4d2a-4f7b-9c8e-1a2b3c4d5e6f";

function storedProfile(content: ProfileContent): StoredProfile {
  return {
    id: PROFILE_ID,
    name: "A profile",
    tagline: "",
    content,
    sourceFileName: null,
    sourceFileKey: null,
    updatedAt: new Date("2026-01-01T00:00:00Z"),
  };
}

const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/cvs/pdf", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  h.get.mockReset();
  // No key: a PDF needs no Claude call.
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  resetEnvCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("POST /api/cvs/pdf", () => {
  it("downloads the PDF of an unsaved result", async () => {
    h.get.mockResolvedValue(storedProfile(jane));
    const response = await post({
      profileId: PROFILE_ID,
      generation: frontendEn,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''Jane%20Example%20-%20Frontend%20Developer%20-%20CV.pdf",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    expect(h.get).toHaveBeenCalledWith(PROFILE_ID);
  });

  it("works for a job outside tech (nurse), with every CV line", async () => {
    h.get.mockResolvedValue(storedProfile(nurse));
    const response = await post({ profileId: PROFILE_ID, generation: nurseEn });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''Maria%20Example%20-%20Registered%20Nurse%2C%20Medical-Surgical%20-%20CV.pdf",
    );
    const text = pdfText(new Uint8Array(await response.arrayBuffer()));
    const doc = buildCvDocument(
      nurse,
      nurseEn,
      detectRewritten(nurse, nurseEn),
    );
    for (const line of cvPlainText(doc).split("\n")) {
      expect(text).toContain(line);
    }
  });

  it("percent-encodes letters outside ASCII in the file name", async () => {
    const joao = {
      ...jane,
      contact: { ...jane.contact, fullName: "João Exemplo" },
    };
    h.get.mockResolvedValue(storedProfile(joao));
    const response = await post({
      profileId: PROFILE_ID,
      generation: frontendEn,
    });

    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''Jo%C3%A3o%20Exemplo%20-%20Frontend%20Developer%20-%20CV.pdf",
    );
  });

  it("refuses with profile_changed when the profile no longer backs the CV", async () => {
    // The skills were removed after the CV was written.
    const edited = { ...jane, skills: [] };
    expect(evaluateGeneration(edited, frontendEn).violations).not.toEqual([]);
    h.get.mockResolvedValue(storedProfile(edited));

    const response = await post({
      profileId: PROFILE_ID,
      generation: frontendEn,
    });

    expect(response.status).toBe(409);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await response.json()).toEqual({ error: "profile_changed" });
  });

  it("reports profile_missing for a deleted profile", async () => {
    h.get.mockResolvedValue(null);
    const response = await post({
      profileId: PROFILE_ID,
      generation: frontendEn,
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "profile_missing" });
  });

  it.each([
    ["a body that is not JSON", "{not json"],
    ["no generation", { profileId: PROFILE_ID }],
    ["a profile id that is not a UUID", { profileId: "1", generation: {} }],
    [
      "a generation that fails the schema",
      { profileId: PROFILE_ID, generation: { ...frontendEn, cv: null } },
    ],
  ])("refuses %s with invalid_input", async (_, body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_input" });
    expect(h.get).not.toHaveBeenCalled();
  });

  it("answers unknown, without details, when the lookup fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    h.get.mockRejectedValue(new Error("connection refused: secret details"));

    const response = await post({
      profileId: PROFILE_ID,
      generation: frontendEn,
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "unknown" });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
