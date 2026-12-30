import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fakeStreamJson,
  type FakeReply,
} from "../../../tests/helpers/fake-claude";
import extraction from "../../../tests/fixtures/extractions/jane-example.json";
import janeProfile from "../../../tests/fixtures/jane-example.profile.json";
import nurseProfile from "../../../tests/fixtures/nurse.profile.json";

import { ProfileDraftSchema, type ProfileDraft } from "@/core/schemas/ai";
import type { ProfileContent } from "@/core/schemas/profile";
import type { ProgressEvent } from "@/core/schemas/stream";

import { analyzeCv, type CvSource } from "./analyze";
import type { StreamJson } from "./client";

const docx: CvSource = { kind: "docx", html: "<p>Jane Example</p>" };
const janeText = JSON.stringify(extraction);

async function run(
  replies: FakeReply[],
  source: CvSource = docx,
  signal?: AbortSignal,
) {
  const streamJson = fakeStreamJson(replies);
  const events: ProgressEvent[] = [];
  const result = await analyzeCv({
    source,
    streamJson,
    ...(signal && { signal }),
    onProgress: (event) => events.push(event),
  });
  return { result, events, calls: streamJson.calls };
}

/** The extraction Claude would return for a stored profile (ids dropped). */
function toExtraction(profile: ProfileContent, tagline: string): ProfileDraft {
  const { linkedin = "", github = "", portfolio = "" } = profile.contact.links;
  return {
    contact: { ...profile.contact, links: { linkedin, github, portfolio } },
    tagline,
    summary: profile.summary.text,
    experience: profile.experience.map((item) => ({
      role: item.role,
      company: item.company,
      start: item.start,
      end: item.end ?? "",
      current: item.end === null,
      bullets: item.bullets.map(({ text }) => text),
    })),
    projects: profile.projects.map((item) => ({
      name: item.name,
      technologies: item.technologies,
      description: item.description.text,
    })),
    education: profile.education.map(
      ({ degree, institution, startYear, endYear }) => ({
        degree,
        institution,
        startYear,
        endYear,
      }),
    ),
    skills: profile.skills.map(({ name }) => name),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("analyzeCv", () => {
  it("reports each section as it completes and returns the draft with ids", async () => {
    const { result, events } = await run([{ text: janeText, chunkSize: 7 }]);

    expect(events).toEqual([
      {
        type: "progress",
        step: 1,
        total: 5,
        id: "contact",
        values: { links: 1 },
      },
      {
        type: "progress",
        step: 2,
        total: 5,
        id: "experience",
        values: { count: 2 },
      },
      {
        type: "progress",
        step: 3,
        total: 5,
        id: "projects",
        values: { count: 1 },
      },
      {
        type: "progress",
        step: 4,
        total: 5,
        id: "education",
        values: { count: 1 },
      },
      {
        type: "progress",
        step: 5,
        total: 5,
        id: "skills",
        values: { count: 8 },
      },
    ]);
    expect(result).toEqual({
      tagline: "React + TypeScript",
      content: janeProfile,
    });
  });

  it("handles a CV from outside tech the same way", async () => {
    const nurse = nurseProfile as ProfileContent;
    const text = JSON.stringify(toExtraction(nurse, "Registered Nurse"));

    const { result, events } = await run([{ text, chunkSize: 5 }]);

    expect(events.map(({ id, values }) => [id, values])).toEqual([
      ["contact", { links: 0 }],
      ["experience", { count: 2 }],
      ["projects", { count: 0 }],
      ["education", { count: 1 }],
      ["skills", { count: 5 }],
    ]);
    expect(result).toEqual({ tagline: "Registered Nurse", content: nurse });
  });

  it("sends a PDF as a base64 document block before the instructions", async () => {
    const data = new TextEncoder().encode("%PDF-1.7 fake");
    const { calls } = await run([{ text: janeText }], { kind: "pdf", data });

    expect(calls).toHaveLength(1);
    const [message] = calls[0]!.messages;
    expect(message?.role).toBe("user");
    const content = message?.content;
    expect(Array.isArray(content) && content.length).toBe(2);
    if (!Array.isArray(content)) throw new Error("expected content blocks");
    expect(content[0]).toEqual({
      type: "document",
      source: {
        type: "base64",
        media_type: "application/pdf",
        data: Buffer.from(data).toString("base64"),
      },
    });
    expect(content[1]?.type).toBe("text");
  });

  it("sends a DOCX as text that contains its HTML", async () => {
    const html = "<h1>Maria Example</h1><p>Registered Nurse</p>";
    const { calls } = await run([{ text: janeText }], { kind: "docx", html });

    const content = calls[0]!.messages[0]?.content;
    if (!Array.isArray(content)) throw new Error("expected content blocks");
    expect(content.every((block) => block.type === "text")).toBe(true);
    expect(
      content
        .map((block) => (block.type === "text" ? block.text : ""))
        .join(""),
    ).toContain(html);
  });

  it("asks for the extraction schema with the system prompt and passes the signal on", async () => {
    const controller = new AbortController();
    const { calls } = await run([{ text: janeText }], docx, controller.signal);

    expect(calls[0]?.schema).toBe(ProfileDraftSchema);
    expect(calls[0]?.system).toMatch(/never improve, infer or invent/i);
    expect(calls[0]?.signal).toBe(controller.signal);
  });

  it.each(["max_tokens", "model_context_window_exceeded"])(
    "fails with cut_off when the reply stopped at %s",
    async (stopReason) => {
      await expect(
        run([{ text: janeText.slice(0, 200), stopReason }]),
      ).rejects.toMatchObject({ name: "AppError", code: "cut_off" });
    },
  );

  it("fails with refused on a refusal and logs the category on the server only", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const error = await run([
      { text: "", stopReason: "refusal", refusalCategory: "cyber" },
    ]).catch((e: unknown) => e);

    expect(error).toMatchObject({ name: "AppError", code: "refused" });
    expect((error as { details?: unknown }).details).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("cyber"));
  });

  it.each(["schema_enforcement_failed", "pause_turn"])(
    "fails with ai_invalid on stop reason %s",
    async (stopReason) => {
      await expect(run([{ text: janeText, stopReason }])).rejects.toMatchObject(
        { name: "AppError", code: "ai_invalid" },
      );
    },
  );

  it("fails with ai_invalid on JSON that breaks the schema", async () => {
    const broken = JSON.stringify({ ...extraction, skills: "React" });
    await expect(run([{ text: broken }])).rejects.toMatchObject({
      name: "AppError",
      code: "ai_invalid",
    });
  });

  it("fails with ai_invalid on text that is not JSON", async () => {
    await expect(run([{ text: "{ not json" }])).rejects.toMatchObject({
      name: "AppError",
      code: "ai_invalid",
    });
  });

  it("maps an SDK error thrown while streaming", async () => {
    const streamJson: StreamJson = () => ({
      chunks: (async function* () {
        yield "{";
        throw new Anthropic.RateLimitError(
          429,
          undefined,
          "slow down",
          new Headers(),
        );
      })(),
      final: () => Promise.reject(new Error("unreachable")),
    });

    await expect(
      analyzeCv({ source: docx, streamJson, onProgress: () => {} }),
    ).rejects.toMatchObject({ name: "AppError", code: "rate_limited" });
  });
});
