import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MAX_UPLOAD_BYTES, validateUpload } from "@/core/files";

const PDF_MIME = "application/pdf";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const headOf = (name: string) =>
  readFileSync(
    new URL(`../../tests/fixtures/files/${name}`, import.meta.url),
  ).subarray(0, 8);

const pdfHead = headOf("jane-example-cv.pdf");
const docxHead = headOf("jane-example-cv.docx");

const pdf = { name: "cv.pdf", type: PDF_MIME, size: 1000, head: pdfHead };
const docx = { name: "cv.docx", type: DOCX_MIME, size: 1000, head: docxHead };

const badType = { ok: false, code: "invalid_file_type" };

describe("validateUpload", () => {
  it("allows 5 MB", () => {
    expect(MAX_UPLOAD_BYTES).toBe(5 * 1024 * 1024);
  });

  it.each([
    ["jane-example-cv.pdf", PDF_MIME, "pdf"],
    ["jane-example-cv.docx", DOCX_MIME, "docx"],
    ["nurse-example-cv.pdf", PDF_MIME, "pdf"],
  ])("accepts %s", (name, type, kind) => {
    const head = headOf(name);
    expect(validateUpload({ name, type, size: 1000, head })).toEqual({
      ok: true,
      kind,
    });
  });

  it.each([
    ["JANE.PDF", pdfHead, "pdf"],
    ["Jane.Docx", docxHead, "docx"],
  ])("accepts %s with an empty MIME type", (name, head, kind) => {
    expect(validateUpload({ name, type: "", size: 1000, head })).toEqual({
      ok: true,
      kind,
    });
  });

  it.each([
    ["a text file named .pdf", { ...pdf, head: headOf("text-renamed.pdf") }],
    ["a PDF named .docx", { ...docx, head: pdfHead }],
    ["a zip named .pdf", { ...pdf, head: docxHead }],
    ["an empty file", { ...pdf, size: 0, head: new Uint8Array() }],
    ["a cut-off signature", { ...pdf, head: pdfHead.subarray(0, 4) }],
    ["a .docx declared as PDF", { ...docx, type: PDF_MIME }],
    ["a .pdf declared as DOCX", { ...pdf, type: DOCX_MIME }],
    ["a .pdf declared as text", { ...pdf, type: "text/plain" }],
    [
      "a text file named .pdf, with no MIME type",
      { ...pdf, type: "", head: headOf("text-renamed.pdf") },
    ],
    [
      "a PDF named .docx, with no MIME type",
      { ...docx, type: "", head: pdfHead },
    ],
    ["a .txt file", { ...pdf, name: "cv.txt", type: "text/plain" }],
    ["a .txt file with a PDF inside", { ...pdf, name: "cv.txt", type: "" }],
    ["a name without an extension", { ...pdf, name: "pdf" }],
    ["an extension that is not last", { ...pdf, name: "cv.pdf.exe" }],
  ])("rejects %s", (_case, file) => {
    expect(validateUpload(file)).toEqual(badType);
  });

  // The zip is only known to lack word/document.xml once mammoth reads it.
  it("accepts any zip named .docx", () => {
    const head = headOf("zip-renamed.docx");
    expect(validateUpload({ ...docx, head })).toEqual({
      ok: true,
      kind: "docx",
    });
  });

  it("accepts a file of exactly the maximum size", () => {
    expect(validateUpload({ ...pdf, size: MAX_UPLOAD_BYTES })).toEqual({
      ok: true,
      kind: "pdf",
    });
  });

  it("rejects a file one byte over the maximum size", () => {
    expect(validateUpload({ ...pdf, size: MAX_UPLOAD_BYTES + 1 })).toEqual({
      ok: false,
      code: "file_too_large",
    });
  });
});
