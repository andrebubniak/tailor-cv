import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fakeStreamJson,
  type FakeReply,
} from "../../../tests/helpers/fake-claude";
import backendPtJson from "../../../tests/fixtures/generations/backend-pt.json";
import frontendEnJson from "../../../tests/fixtures/generations/frontend-en.json";
import noCompanyJson from "../../../tests/fixtures/generations/no-company.json";
import nurseEnJson from "../../../tests/fixtures/generations/nurse-en.json";
import janeJson from "../../../tests/fixtures/jane-example.profile.json";
import nurseJson from "../../../tests/fixtures/nurse.profile.json";

import { scoreAts } from "@/core/ats";
import { buildCvDocument } from "@/core/cv-document";
import { AppError } from "@/core/errors";
import { detectRewritten } from "@/core/rewritten";
import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";
import {
  GenerateResultSchema,
  type GenerateEvent,
} from "@/core/schemas/stream";
import type { Violation } from "@/core/traceability";

import { evaluateGeneration, generateCv } from "./generate";

const jane: ProfileContent = ProfileContentSchema.parse(janeJson);
const nurse: ProfileContent = ProfileContentSchema.parse(nurseJson);
const frontendEn: Generation = GenerationSchema.parse(frontendEnJson);
const nurseEn: Generation = GenerationSchema.parse(nurseEnJson);

const PROFILE_ID = "0b6f3c1e-4d2a-4f7b-9c8e-1a2b3c4d5e6f";

function jd(name: string): string {
  return readFileSync(
    new URL(`../../../tests/fixtures/jds/${name}.txt`, import.meta.url),
    "utf8",
  );
}

/** frontend-en with a number that no cited source contains. */
function fabricated(): Generation {
  const gen = structuredClone(frontendEn);
  const bullet = gen.cv.experience[0]?.bullets[1];
  if (bullet === undefined) throw new Error("fixture changed");
  bullet.text =
    "Moved data fetching to the server, cutting page load time by 45%";
  return gen;
}

const reply = (gen: Generation, chunkSize = 37): FakeReply => ({
  text: JSON.stringify(gen),
  chunkSize,
});

async function run(
  replies: FakeReply[],
  {
    profile = jane,
    jobDescription = jd("frontend-en"),
    signal,
    onEvent,
  }: {
    profile?: ProfileContent;
    jobDescription?: string;
    signal?: AbortSignal;
    onEvent?: (event: GenerateEvent) => void;
  } = {},
) {
  const streamJson = fakeStreamJson(replies);
  const events: GenerateEvent[] = [];
  const promise = generateCv({
    profileId: PROFILE_ID,
    profileName: "Frontend",
    profile,
    jobDescription,
    streamJson,
    ...(signal && { signal }),
    emit: (event) => {
      events.push(event);
      onEvent?.(event);
    },
  });
  return { promise, events, calls: streamJson.calls };
}

const kinds = (events: GenerateEvent[]) =>
  events.map((event) => (event.type === "progress" ? event.id : event.type));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("generateCv", () => {
  it("reports each step as its section arrives, then scores a clean CV", async () => {
    const { promise, events, calls } = await run([reply(frontendEn)]);
    const result = await promise;

    expect(events).toEqual([
      { type: "job", job: frontendEn.job },
      {
        type: "progress",
        step: 1,
        total: 4,
        id: "keywords",
        values: { count: 8 },
      },
      {
        type: "progress",
        step: 2,
        total: 4,
        id: "requirements",
        values: { count: 5, profileName: "Frontend" },
      },
      { type: "progress", step: 3, total: 4, id: "write" },
      { type: "progress", step: 4, total: 4, id: "score" },
    ]);
    expect(calls).toHaveLength(1);

    const rewritten = detectRewritten(jane, frontendEn);
    const ats = scoreAts(
      buildCvDocument(jane, frontendEn, rewritten),
      frontendEn.keywords,
    );
    expect(result).toEqual({
      profileId: PROFILE_ID,
      profileName: "Frontend",
      jobDescription: jd("frontend-en"),
      generation: frontendEn,
      ats,
      rewritten,
      requirementsSummary: { met: 1, partial: 2, missing: 2 },
    });
    expect(result.ats.label).toBe(ats.label);
    expect(GenerateResultSchema.parse(result)).toEqual(result);
  });

  it("keeps an unstated company and location null (no-company)", async () => {
    const { promise, events } = await run(
      [{ text: JSON.stringify(noCompanyJson) }],
      { jobDescription: jd("no-company") },
    );
    const result = await promise;

    expect(result.generation.job.company).toBeNull();
    expect(result.generation.job.location).toBeNull();
    expect(events[0]).toEqual({
      type: "job",
      job: expect.objectContaining({ company: null, location: null }),
    });
  });

  it("returns a clean result for a Portuguese job (backend-pt)", async () => {
    const { promise } = await run([{ text: JSON.stringify(backendPtJson) }], {
      jobDescription: jd("backend-pt"),
    });
    const result = await promise;

    expect(result.generation.job.language).toBe("pt-BR");
    expect(evaluateGeneration(jane, result.generation).violations).toEqual([]);
  });

  it("works for a job outside tech (nurse-en)", async () => {
    const { promise, events } = await run([reply(nurseEn)], {
      profile: nurse,
      jobDescription: jd("nurse-en"),
    });
    const result = await promise;

    expect(kinds(events)).toEqual([
      "job",
      "keywords",
      "requirements",
      "write",
      "score",
    ]);
    expect(result.generation).toEqual(nurseEn);
    expect(result.requirementsSummary).toEqual({
      met: 3,
      partial: 0,
      missing: 1,
    });
    expect(result.ats.label).toBe("strong");
  });

  it("sends the profile with its ids, the job description verbatim and the rules", async () => {
    const controller = new AbortController();
    const jobDescription = jd("backend-pt");
    const { promise, calls } = await run(
      [{ text: JSON.stringify(backendPtJson) }],
      { jobDescription, signal: controller.signal },
    );
    await promise;

    const call = calls[0];
    expect(call?.schema).toBe(GenerationSchema);
    expect(call?.signal).toBe(controller.signal);
    expect(call?.messages).toHaveLength(1);
    const message = call?.messages[0];
    expect(message?.role).toBe("user");
    const content = String(message?.content);
    expect(content).toContain(jobDescription);
    const { summary, experience, projects, education, skills } = jane;
    const facts = { summary, experience, projects, education, skills };
    expect(content).toContain(JSON.stringify(facts, null, 2));
    expect(content).toContain('"id": "e1b2"');
    expect(content).not.toContain(jane.contact.email);

    const system = call?.system ?? "";
    for (const rule of [
      /only facts from the profile/i,
      /cites? .*profile ids/i,
      /job description's language/i,
      /proper names \(tools, technologies, certifications, products, organisations\) exactly as written/i,
      /missing.*never.*"cv"|no term of a "missing" requirement may appear anywhere in "cv"/i,
      /labels[\s\S]*job description's language/i,
    ]) {
      expect(system).toMatch(rule);
    }
  });

  it("retries once with the violations appended to the conversation", async () => {
    const first = JSON.stringify(fabricated());
    const { promise, events, calls } = await run([
      { text: first, chunkSize: 50 },
      reply(frontendEn),
    ]);
    const result = await promise;

    expect(calls).toHaveLength(2);
    const [call1, call2] = calls;
    expect(call2?.system).toBe(call1?.system);
    expect(call2?.schema).toBe(GenerationSchema);
    // Append-only: the first request, Claude's reply, then the violations.
    expect(call2?.messages.slice(0, 1)).toEqual(call1?.messages);
    expect(call2?.messages[1]).toEqual({ role: "assistant", content: first });
    const last = call2?.messages.at(-1);
    expect(last?.role).toBe("user");
    expect(String(last?.content)).toMatch(
      /unsourced_number.*experience\.e1\.1.*45%/,
    );
    expect(call2?.messages).toHaveLength(3);

    expect(result.generation).toEqual(frontendEn);
    expect(evaluateGeneration(jane, result.generation).violations).toEqual([]);

    // The retry's sections tick nothing again: each step is reported once, in
    // order, and `score` only after the passing check.
    expect(kinds(events)).toEqual([
      "job",
      "keywords",
      "requirements",
      "write",
      "score",
    ]);
    const steps = events.flatMap((event) =>
      event.type === "progress" ? [event.step] : [],
    );
    expect(steps).toEqual([1, 2, 3, 4]);
  });

  it("fails with check_failed and the violations when the retry fails too", async () => {
    const { promise, events, calls } = await run([
      reply(fabricated()),
      reply(fabricated()),
    ]);
    const error = await promise.catch((e: unknown) => e);

    expect(calls).toHaveLength(2);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: "check_failed" });
    const violations = (error as AppError).details as Violation[];
    expect(violations).toContainEqual({
      code: "unsourced_number",
      path: "experience.e1.1",
      detail: expect.stringContaining("45%"),
    });
    expect(kinds(events)).not.toContain("score");
    expect(kinds(events)).not.toContain("result");
  });

  it("fails with refused on a refusal, without a retry", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { promise, calls } = await run([
      { text: "", stopReason: "refusal", refusalCategory: "other" },
    ]);

    await expect(promise).rejects.toMatchObject({
      name: "AppError",
      code: "refused",
    });
    expect(calls).toHaveLength(1);
  });

  it("fails with refused when the retry is refused", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { promise, calls } = await run([
      reply(fabricated()),
      { text: "", stopReason: "refusal" },
    ]);

    await expect(promise).rejects.toMatchObject({ code: "refused" });
    expect(calls).toHaveLength(2);
  });

  it("fails with ai_invalid on a reply that breaks the schema, without a retry", async () => {
    const { promise, calls } = await run([{ text: '{"job": {}}' }]);

    await expect(promise).rejects.toMatchObject({ code: "ai_invalid" });
    expect(calls).toHaveLength(1);
  });

  it("maps a thrown stream error to an AppError", async () => {
    const streamJson = () => {
      throw new Error("socket hang up");
    };
    await expect(
      generateCv({
        profileId: PROFILE_ID,
        profileName: "Frontend",
        profile: jane,
        jobDescription: jd("frontend-en"),
        streamJson,
        emit: () => {},
      }),
    ).rejects.toMatchObject({ name: "AppError", code: "unknown" });
  });

  it("stops and emits nothing more once the signal is aborted", async () => {
    const controller = new AbortController();
    const { promise, events, calls } = await run(
      [reply(frontendEn, 5), reply(frontendEn)],
      {
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === "progress" && event.id === "keywords") {
            controller.abort();
          }
        },
      },
    );

    await expect(promise).rejects.toBeInstanceOf(AppError);
    expect(kinds(events)).toEqual(["job", "keywords"]);
    expect(calls).toHaveLength(1);
  });

  it("does not retry once the signal is aborted", async () => {
    const controller = new AbortController();
    const { promise, events, calls } = await run(
      [reply(fabricated()), reply(frontendEn)],
      {
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === "progress" && event.id === "write") {
            controller.abort();
          }
        },
      },
    );

    await expect(promise).rejects.toBeInstanceOf(AppError);
    expect(calls).toHaveLength(1);
    expect(kinds(events)).toEqual(["job", "keywords", "requirements", "write"]);
  });
});

describe("evaluateGeneration", () => {
  it("checks, marks and scores a generation", () => {
    const rewritten = detectRewritten(jane, frontendEn);
    expect(evaluateGeneration(jane, frontendEn)).toEqual({
      violations: [],
      rewritten,
      ats: scoreAts(
        buildCvDocument(jane, frontendEn, rewritten),
        frontendEn.keywords,
      ),
      requirementsSummary: { met: 1, partial: 2, missing: 2 },
    });
  });

  it("returns the checker's violations", () => {
    expect(
      evaluateGeneration(jane, fabricated()).violations.map(
        ({ code, path }) => ({ code, path }),
      ),
    ).toEqual([{ code: "unsourced_number", path: "experience.e1.1" }]);
  });
});
