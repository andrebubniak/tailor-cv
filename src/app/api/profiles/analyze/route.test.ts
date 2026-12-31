import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { toExtraction } from "../../../../../tests/helpers/extraction";
import {
  fakeStreamJson,
  type FakeReply,
} from "../../../../../tests/helpers/fake-claude";
import extraction from "../../../../../tests/fixtures/extractions/jane-example.json";
import nurseProfile from "../../../../../tests/fixtures/nurse.profile.json";

import { MAX_UPLOAD_BYTES } from "@/core/files";
import type { ProfileContent } from "@/core/schemas/profile";
import { AnalyzeEventSchema, type AnalyzeEvent } from "@/core/schemas/stream";
import type { StreamJson } from "@/server/ai/client";
import { resetEnvCache } from "@/server/env";
import { PENDING_KEY } from "@/server/files";

import { POST } from "./route";

// The route's Claude client and file store, swapped per test: no network,
// and files go to a temp dir instead of storage/.
const h = vi.hoisted(() => ({
  streamJson: undefined as StreamJson | undefined,
  root: "",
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

vi.mock("@/server/files", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/files")>();
  return { ...actual, createFileStore: () => actual.createFileStore(h.root) };
});

const FIXTURES = new URL(
  "../../../../../tests/fixtures/files/",
  import.meta.url,
);
const PDF_MIME = "application/pdf";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const fixture = (name: string) =>
  new Uint8Array(fs.readFileSync(new URL(name, FIXTURES)));

const janeText = JSON.stringify(extraction);

function useClaude(replies: FakeReply[]) {
  const fake = fakeStreamJson(replies);
  h.streamJson = fake;
  return fake;
}

function uploadRequest(
  file: File | undefined,
  init: { headers?: Record<string, string>; signal?: AbortSignal } = {},
): Request {
  const form = new FormData();
  if (file) form.set("file", file);
  return new Request("http://localhost/api/profiles/analyze", {
    method: "POST",
    body: form,
    ...init,
  });
}

const upload = (name: string, type: string, bytes = fixture(name)) =>
  uploadRequest(new File([bytes], name, { type }));

/** Every NDJSON line of the body, each checked against the event schema. */
async function readEvents(response: Response): Promise<AnalyzeEvent[]> {
  expect(response.headers.get("content-type")).toBe("application/x-ndjson");
  const text = await response.text();
  if (text === "") return [];
  expect(text.endsWith("\n")).toBe(true);
  return text
    .slice(0, -1)
    .split("\n")
    .map((line) => AnalyzeEventSchema.parse(JSON.parse(line)));
}

const pendingDir = () => path.join(h.root, "pending");

function pendingFiles(): string[] {
  try {
    return fs.readdirSync(pendingDir());
  } catch {
    return [];
  }
}

/** A pending file from two days ago, which the next upload should remove. */
function oldPendingFile(): string {
  fs.mkdirSync(pendingDir(), { recursive: true });
  const name = "00000000-0000-4000-8000-000000000000.pdf";
  const file = path.join(pendingDir(), name);
  fs.writeFileSync(file, "%PDF-old");
  const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
  fs.utimesSync(file, twoDaysAgo, twoDaysAgo);
  return name;
}

const STEPS = ["contact", "experience", "projects", "education", "skills"];

beforeEach(() => {
  h.root = fs.mkdtempSync(path.join(os.tmpdir(), "tailor-cv-analyze-"));
  h.streamJson = undefined;
  vi.stubEnv("DATABASE_URL", "postgresql://test@localhost:5432/test");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
  resetEnvCache();
});

afterEach(() => {
  fs.rmSync(h.root, { recursive: true, force: true });
  vi.unstubAllEnvs();
  resetEnvCache();
  vi.restoreAllMocks();
});

describe("POST /api/profiles/analyze", () => {
  it("streams progress, then the draft with the saved pending file (PDF)", async () => {
    const claude = useClaude([{ text: janeText, chunkSize: 9 }]);
    const pdf = fixture("jane-example-cv.pdf");

    const events = await readEvents(
      await POST(upload("jane-example-cv.pdf", PDF_MIME, pdf)),
    );

    expect(
      events.slice(0, -1).map((e) => e.type === "progress" && e.id),
    ).toEqual(STEPS);
    const last = events.at(-1);
    if (last?.type !== "result") throw new Error("expected a result");
    expect(last.pendingFileKey).toMatch(PENDING_KEY);
    expect(last.pendingFileKey.endsWith(".pdf")).toBe(true);
    expect(last.sourceFileName).toBe("jane-example-cv.pdf");
    expect(last.tagline).toBe("React + TypeScript");
    expect(last.content.contact.fullName).toBe("Jane Example");

    // The file is kept, byte for byte, under its new key only.
    expect(pendingFiles()).toEqual([last.pendingFileKey]);
    const saved = fs.readFileSync(path.join(pendingDir(), last.pendingFileKey));
    expect(new Uint8Array(saved)).toEqual(pdf);

    // Claude got the PDF itself as a document block.
    expect(claude.calls).toHaveLength(1);
    const content = claude.calls[0]?.messages[0]?.content;
    expect(content).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "document",
          source: expect.objectContaining({
            data: Buffer.from(pdf).toString("base64"),
          }),
        }),
      ]),
    );
    expect(claude.calls[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("sends a DOCX to Claude as HTML and keeps the .docx file", async () => {
    const claude = useClaude([{ text: janeText }]);

    const events = await readEvents(
      await POST(upload("jane-example-cv.docx", DOCX_MIME)),
    );

    const last = events.at(-1);
    if (last?.type !== "result") throw new Error("expected a result");
    expect(last.pendingFileKey).toMatch(PENDING_KEY);
    expect(last.pendingFileKey.endsWith(".docx")).toBe(true);
    expect(last.sourceFileName).toBe("jane-example-cv.docx");
    expect(pendingFiles()).toEqual([last.pendingFileKey]);

    const content = claude.calls[0]?.messages[0]?.content;
    expect(JSON.stringify(content)).toContain("<p>Jane Example</p>");
    expect(JSON.stringify(content)).not.toContain('"document"');
  });

  it("works for a CV outside tech (nurse PDF)", async () => {
    const nurse = nurseProfile as ProfileContent;
    useClaude([
      { text: JSON.stringify(toExtraction(nurse, "Registered Nurse")) },
    ]);

    const events = await readEvents(
      await POST(upload("nurse-example-cv.pdf", PDF_MIME)),
    );

    const last = events.at(-1);
    if (last?.type !== "result") throw new Error("expected a result");
    expect(last.tagline).toBe("Registered Nurse");
    expect(last.content).toEqual(nurse);
    expect(last.sourceFileName).toBe("nurse-example-cv.pdf");
  });

  it("accepts an empty MIME type when the signature matches", async () => {
    useClaude([{ text: janeText }]);

    const events = await readEvents(
      await POST(upload("jane-example-cv.pdf", "")),
    );

    expect(events.at(-1)?.type).toBe("result");
  });

  it("still checks the signature when no MIME type was declared", async () => {
    const events = await readEvents(await POST(upload("text-renamed.pdf", "")));

    expect(events).toEqual([{ type: "error", code: "invalid_file_type" }]);
    expect(pendingFiles()).toEqual([]);
  });

  it("rejects a declared MIME type that does not fit the extension", async () => {
    const events = await readEvents(
      await POST(upload("jane-example-cv.pdf", "text/plain")),
    );

    expect(events).toEqual([{ type: "error", code: "invalid_file_type" }]);
  });

  it("rejects a text file named .pdf with one error line and saves nothing", async () => {
    const claude = useClaude([{ text: janeText }]);

    const events = await readEvents(
      await POST(upload("text-renamed.pdf", PDF_MIME)),
    );

    expect(events).toEqual([{ type: "error", code: "invalid_file_type" }]);
    expect(pendingFiles()).toEqual([]);
    expect(claude.calls).toHaveLength(0);
  });

  it("rejects a zip without a Word document (mammoth fails) and saves nothing", async () => {
    const claude = useClaude([{ text: janeText }]);

    const events = await readEvents(
      await POST(upload("zip-renamed.docx", DOCX_MIME)),
    );

    expect(events).toEqual([{ type: "error", code: "invalid_file_type" }]);
    expect(pendingFiles()).toEqual([]);
    expect(claude.calls).toHaveLength(0);
  });

  it("rejects a file over the size limit and saves nothing", async () => {
    const claude = useClaude([{ text: janeText }]);
    const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    big.set(new TextEncoder().encode("%PDF-1.7\n"));

    const events = await readEvents(
      await POST(upload("big.pdf", PDF_MIME, big)),
    );

    expect(events).toEqual([{ type: "error", code: "file_too_large" }]);
    expect(pendingFiles()).toEqual([]);
    expect(claude.calls).toHaveLength(0);
  });

  it("rejects a body declared larger than the limit before reading it", async () => {
    const formData = vi.spyOn(Request.prototype, "formData");
    const request = uploadRequest(
      new File([fixture("jane-example-cv.pdf")], "jane-example-cv.pdf", {
        type: PDF_MIME,
      }),
      { headers: { "content-length": String(2 * MAX_UPLOAD_BYTES) } },
    );

    const events = await readEvents(await POST(request));

    expect(events).toEqual([{ type: "error", code: "file_too_large" }]);
    expect(formData).not.toHaveBeenCalled();
    expect(pendingFiles()).toEqual([]);
  });

  it("returns invalid_input when the file field is missing", async () => {
    const events = await readEvents(await POST(uploadRequest(undefined)));

    expect(events).toEqual([{ type: "error", code: "invalid_input" }]);
    expect(pendingFiles()).toEqual([]);
  });

  it("returns invalid_input when the file field is text", async () => {
    const form = new FormData();
    form.set("file", "not a file");
    const request = new Request("http://localhost/api/profiles/analyze", {
      method: "POST",
      body: form,
    });

    const events = await readEvents(await POST(request));

    expect(events).toEqual([{ type: "error", code: "invalid_input" }]);
  });

  it("returns invalid_input when the body is not multipart", async () => {
    const request = new Request("http://localhost/api/profiles/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });

    const events = await readEvents(await POST(request));

    expect(events).toEqual([{ type: "error", code: "invalid_input" }]);
  });

  it("without an API key, reports api_key_missing and touches no file", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    resetEnvCache();
    const old = oldPendingFile();

    const events = await readEvents(
      await POST(upload("jane-example-cv.pdf", PDF_MIME)),
    );

    expect(events).toEqual([{ type: "error", code: "api_key_missing" }]);
    // Not even the cleanup ran.
    expect(pendingFiles()).toEqual([old]);
  });

  it("removes pending files older than a day before saving the new one", async () => {
    useClaude([{ text: janeText }]);
    const old = oldPendingFile();

    const events = await readEvents(
      await POST(upload("jane-example-cv.pdf", PDF_MIME)),
    );

    const last = events.at(-1);
    if (last?.type !== "result") throw new Error("expected a result");
    expect(pendingFiles()).toEqual([last.pendingFileKey]);
    expect(pendingFiles()).not.toContain(old);
  });

  it("ends with the error code when Claude fails mid-stream", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    useClaude([{ text: janeText, stopReason: "refusal" }]);

    const events = await readEvents(
      await POST(upload("jane-example-cv.pdf", PDF_MIME)),
    );

    expect(events.at(-1)).toEqual({ type: "error", code: "refused" });
    expect(events.filter((e) => e.type === "result")).toEqual([]);
  });

  it("deletes the uploaded file when Claude fails, keeping older ones", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // Recent, so the clean-up of old files keeps it.
    fs.mkdirSync(pendingDir(), { recursive: true });
    const other = "11111111-1111-4111-8111-111111111111.pdf";
    fs.writeFileSync(path.join(pendingDir(), other), "%PDF-other");
    useClaude([{ text: janeText, stopReason: "refusal" }]);

    const events = await readEvents(
      await POST(upload("jane-example-cv.pdf", PDF_MIME)),
    );

    expect(events.at(-1)).toEqual({ type: "error", code: "refused" });
    expect(pendingFiles()).toEqual([other]);
  });

  it("stops quietly when the browser aborts mid-stream", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const controller = new AbortController();
    // Contact is complete once the next key starts.
    const cut = janeText.indexOf('"tagline"');
    h.streamJson = () => ({
      chunks: (async function* () {
        yield janeText.slice(0, cut);
        controller.abort();
        yield janeText.slice(cut);
      })(),
      // What the SDK does once its signal is aborted.
      final: async () => {
        throw new Error("Request was aborted.");
      },
    });

    const response = await POST(
      uploadRequest(
        new File([fixture("jane-example-cv.pdf")], "jane-example-cv.pdf", {
          type: PDF_MIME,
        }),
        { signal: controller.signal },
      ),
    );
    const events = await readEvents(response);

    expect(events.every((e) => e.type === "progress")).toBe(true);
    expect(events.map((e) => e.type === "progress" && e.id)).toEqual([
      "contact",
    ]);
    expect(log).not.toHaveBeenCalled();
    // Nobody can save a draft that was never sent. The body closes at the
    // abort, before the route has finished.
    await vi.waitFor(() => expect(pendingFiles()).toEqual([]));
  });
});
