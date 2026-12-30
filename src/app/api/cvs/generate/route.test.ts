import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fakeStreamJson,
  type FakeReply,
} from "../../../../../tests/helpers/fake-claude";
import frontendEnJson from "../../../../../tests/fixtures/generations/frontend-en.json";
import nurseEnJson from "../../../../../tests/fixtures/generations/nurse-en.json";
import janeJson from "../../../../../tests/fixtures/jane-example.profile.json";
import nurseJson from "../../../../../tests/fixtures/nurse.profile.json";

import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";
import { GenerateEventSchema, type GenerateEvent } from "@/core/schemas/stream";
import type { StreamJson, StreamJsonRequest } from "@/server/ai/client";
import type { StoredProfile } from "@/server/db/profiles";
import { resetEnvCache } from "@/server/env";

import { POST } from "./route";

// The route's Claude client and profile lookup, swapped per test: no network
// and no database.
const h = vi.hoisted(() => ({
  streamJson: undefined as StreamJson | undefined,
  get: vi.fn<(id: string) => Promise<StoredProfile | null>>(),
}));

vi.mock("@/server/ai/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/ai/client")>();
  return {
    ...actual,
    createStreamJson: (): StreamJson => (request) => {
      if (h.streamJson === undefined) throw new Error("no fake Claude set");
      return h.streamJson(request);
    },
  };
});

vi.mock("@/server/db/profiles", () => ({ get: h.get }));

const jane: ProfileContent = ProfileContentSchema.parse(janeJson);
const nurse: ProfileContent = ProfileContentSchema.parse(nurseJson);
const frontendEn: Generation = GenerationSchema.parse(frontendEnJson);
const nurseEn: Generation = GenerationSchema.parse(nurseEnJson);

const PROFILE_ID = "0b6f3c1e-4d2a-4f7b-9c8e-1a2b3c4d5e6f";

function jd(name: string): string {
  return readFileSync(
    new URL(`../../../../../tests/fixtures/jds/${name}.txt`, import.meta.url),
    "utf8",
  );
}

function storedProfile(name: string, content: ProfileContent): StoredProfile {
  return {
    id: PROFILE_ID,
    name,
    tagline: "",
    content,
    sourceFileName: null,
    sourceFileKey: null,
    updatedAt: new Date("2026-01-01T00:00:00Z"),
  };
}

function useClaude(replies: FakeReply[]) {
  const fake = fakeStreamJson(replies);
  h.streamJson = fake;
  return fake;
}

const reply = (gen: Generation): FakeReply => ({
  text: JSON.stringify(gen),
  chunkSize: 37,
});

/** frontend-en with a number that no cited source contains. */
function fabricated(): Generation {
  const gen = structuredClone(frontendEn);
  const bullet = gen.cv.experience[0]?.bullets[1];
  if (bullet === undefined) throw new Error("fixture changed");
  bullet.text =
    "Moved data fetching to the server, cutting page load time by 45%";
  return gen;
}

const valid = () => ({
  profileId: PROFILE_ID,
  jobDescription: jd("frontend-en"),
});

function generateRequest(body: unknown, signal?: AbortSignal): Request {
  return new Request("http://localhost/api/cvs/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
    ...(signal && { signal }),
  });
}

async function readText(response: Response): Promise<string> {
  expect(response.headers.get("content-type")).toBe("application/x-ndjson");
  return response.text();
}

/** Every NDJSON line of the body, each checked against the event schema. */
function parseEvents(text: string): GenerateEvent[] {
  if (text === "") return [];
  expect(text.endsWith("\n")).toBe(true);
  return text
    .slice(0, -1)
    .split("\n")
    .map((line) => GenerateEventSchema.parse(JSON.parse(line)));
}

const post = async (body: unknown) =>
  parseEvents(await readText(await POST(generateRequest(body))));

const kinds = (events: GenerateEvent[]) =>
  events.map((event) => (event.type === "progress" ? event.id : event.type));

const STEPS = ["job", "keywords", "requirements", "write", "score", "result"];

beforeEach(() => {
  h.streamJson = undefined;
  h.get.mockReset();
  h.get.mockResolvedValue(storedProfile("Frontend", jane));
  vi.stubEnv("DATABASE_URL", "postgresql://test@localhost:5432/test");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
  resetEnvCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
  vi.restoreAllMocks();
});

describe("POST /api/cvs/generate", () => {
  it("streams the job, the progress and then the result", async () => {
    const claude = useClaude([reply(frontendEn)]);

    const events = await post(valid());

    expect(kinds(events)).toEqual(STEPS);
    const last = events.at(-1);
    if (last?.type !== "result") throw new Error("expected a result");
    expect(last.result.profileId).toBe(PROFILE_ID);
    expect(last.result.profileName).toBe("Frontend");
    expect(last.result.jobDescription).toBe(jd("frontend-en"));
    expect(last.result.generation).toEqual(frontendEn);
    expect(h.get).toHaveBeenCalledExactlyOnceWith(PROFILE_ID);
    expect(claude.calls).toHaveLength(1);
    expect(claude.calls[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("works for a job outside tech (nurse)", async () => {
    h.get.mockResolvedValue(storedProfile("Nursing", nurse));
    useClaude([reply(nurseEn)]);

    const events = await post({
      profileId: PROFILE_ID,
      jobDescription: jd("nurse-en"),
    });

    expect(kinds(events)).toEqual(STEPS);
    const last = events.at(-1);
    if (last?.type !== "result") throw new Error("expected a result");
    expect(last.result.profileName).toBe("Nursing");
    expect(last.result.generation).toEqual(nurseEn);
  });

  it("reports profile_missing for an unknown profile, without calling Claude", async () => {
    h.get.mockResolvedValue(null);
    const claude = useClaude([reply(frontendEn)]);

    const events = await post(valid());

    expect(events).toEqual([{ type: "error", code: "profile_missing" }]);
    expect(claude.calls).toHaveLength(0);
  });

  it.each([
    ["a 49-character job description", { jobDescription: "x".repeat(49) }],
    [
      "a 20001-character job description",
      { jobDescription: "x".repeat(20_001) },
    ],
    ["no job description", { jobDescription: undefined }],
    ["a job description that is not text", { jobDescription: 50 }],
    ["a profile id that is not a uuid", { profileId: "1" }],
    ["no profile id", { profileId: undefined }],
  ])("rejects %s as invalid_input", async (_, change) => {
    const events = await post({ ...valid(), ...change });

    expect(events).toEqual([{ type: "error", code: "invalid_input" }]);
    expect(h.get).not.toHaveBeenCalled();
  });

  it.each(["", "{not json", "null"])(
    "rejects the body %j as invalid_input",
    async (body) => {
      const events = await post(body);

      expect(events).toEqual([{ type: "error", code: "invalid_input" }]);
      expect(h.get).not.toHaveBeenCalled();
    },
  );

  it.each([50, 20_000])(
    "accepts a job description of %i characters, untrimmed",
    async (length) => {
      useClaude([reply(frontendEn)]);
      const jobDescription = `  ${"x".repeat(length - 4)}\n\n`;

      const events = await post({ profileId: PROFILE_ID, jobDescription });

      const last = events.at(-1);
      if (last?.type !== "result") throw new Error("expected a result");
      expect(last.result.jobDescription).toBe(jobDescription);
    },
  );

  it("without an API key, reports api_key_missing and reads no profile", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    resetEnvCache();

    const events = await post(valid());

    expect(events).toEqual([{ type: "error", code: "api_key_missing" }]);
    expect(h.get).not.toHaveBeenCalled();
  });

  it("lists the violations, without their detail, after two bad replies", async () => {
    const claude = useClaude([reply(fabricated()), reply(fabricated())]);

    const events = await post(valid());

    expect(claude.calls).toHaveLength(2);
    expect(kinds(events)).toEqual([
      "job",
      "keywords",
      "requirements",
      "write",
      "error",
    ]);
    expect(events.at(-1)).toEqual({
      type: "error",
      code: "check_failed",
      violations: ["unsourced_number at experience.e1.1"],
    });
  });

  it("aborts the Claude stream and writes nothing more when the request is aborted", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const controller = new AbortController();
    const text = JSON.stringify(frontendEn);
    // The job is complete once the keywords start.
    const cut = text.indexOf('"keywords"');
    let seen: StreamJsonRequest | undefined;
    let abortedInStream = false;
    h.streamJson = (request) => {
      seen = request;
      return {
        chunks: (async function* () {
          yield text.slice(0, cut);
          controller.abort();
          abortedInStream = request.signal?.aborted === true;
          yield text.slice(cut);
        })(),
        // What the SDK does once its signal is aborted.
        final: async () => {
          throw new Error("Request was aborted.");
        },
      };
    };

    const response = await POST(generateRequest(valid(), controller.signal));
    const events = parseEvents(await readText(response));

    expect(abortedInStream).toBe(true);
    expect(seen?.signal?.aborted).toBe(true);
    expect(events).toEqual([{ type: "job", job: frontendEn.job }]);
    expect(log).not.toHaveBeenCalled();
  });
});
