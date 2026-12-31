import "server-only";

import mammoth from "mammoth";

import { AppError } from "@/core/errors";
import { MAX_UPLOAD_BYTES, validateUpload } from "@/core/files";
import type { AnalyzeEvent } from "@/core/schemas/stream";
import { analyzeCv, type CvSource } from "@/server/ai/analyze";
import { createStreamJson } from "@/server/ai/client";
import { requireAnthropicKey } from "@/server/env";
import { createFileStore } from "@/server/files";
import { ndjsonResponse } from "@/server/http/ndjson";

// Reads an uploaded CV with Claude and streams the profile draft as NDJSON
// (see README: Architecture). Nothing reaches the profile table here: the file
// waits in pending/ until the owner reviews the draft and saves it.

const streamJson = createStreamJson();

// Room for the multipart boundary and part headers around the file.
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const SIGNATURE_BYTES = 8;
const GENERIC_MIME = "application/octet-stream";

/** The `file` field of the multipart body, or AppError("invalid_input"). */
async function readFile(request: Request): Promise<File> {
  // A declared size this large can be refused before the body is read.
  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES) {
    throw new AppError("file_too_large");
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new AppError("invalid_input");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("invalid_input");
  return file;
}

/** The DOCX as HTML. A zip that is not a Word document is `invalid_file_type`. */
async function docxToHtml(data: Uint8Array): Promise<string> {
  try {
    const { value } = await mammoth.convertToHtml({
      buffer: Buffer.from(data.buffer, data.byteOffset, data.byteLength),
    });
    return value;
  } catch {
    throw new AppError("invalid_file_type");
  }
}

export function POST(request: Request): Response {
  return ndjsonResponse<AnalyzeEvent>(async (send, signal) => {
    // First, so a missing key leaves every file as it was.
    requireAnthropicKey();
    const files = createFileStore();
    await files.cleanupPending();

    const file = await readFile(request);
    const data = new Uint8Array(await file.arrayBuffer());
    const check = validateUpload({
      name: file.name,
      // A browser that knows no type for the file sends this generic one in
      // the multipart body; it means "not declared", like an empty type.
      type: file.type === GENERIC_MIME ? "" : file.type,
      // The real length, not a size the browser declared.
      size: data.byteLength,
      head: data.subarray(0, SIGNATURE_BYTES),
    });
    if (!check.ok) throw new AppError(check.code);

    const source: CvSource =
      check.kind === "pdf"
        ? { kind: "pdf", data }
        : { kind: "docx", html: await docxToHtml(data) };

    const pendingFileKey = await files.savePending(data, check.kind);
    let draft: Awaited<ReturnType<typeof analyzeCv>>;
    try {
      draft = await analyzeCv({ source, streamJson, signal, onProgress: send });
    } catch (error) {
      // No draft reaches the browser, so nothing can ever save this file.
      await files.removePending(pendingFileKey).catch(() => {});
      throw error;
    }
    const { tagline, content } = draft;
    send({
      type: "result",
      tagline,
      content,
      pendingFileKey,
      sourceFileName: file.name,
    });
  }, request);
}
