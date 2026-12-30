import "server-only";

import { renderToBuffer } from "@react-pdf/renderer";

import type { CvDocument } from "@/core/cv-document";

import { CvPdf } from "./cv-pdf";

// Turns the CV view-model into PDF bytes and names the downloaded file.

/** The CV as a PDF file (A4, Inter embedded, real selectable text). */
export async function renderCvPdf(
  doc: CvDocument,
): Promise<Uint8Array<ArrayBuffer>> {
  // Called, not mounted: react-pdf wants the <Document> element itself.
  const buffer = await renderToBuffer(CvPdf({ doc }));
  return new Uint8Array(buffer);
}

// Characters Windows, macOS or Linux reject in a file name, and control
// characters (a line break in a job title must not reach a header).
const UNSAFE = /[/\\:*?"<>|]/g;
const CONTROL = /[\u0000-\u001f\u007f]/g;

const clean = (part: string) =>
  part.replace(CONTROL, " ").replace(UNSAFE, "").replace(/\s+/g, " ").trim();

/**
 * "<Full Name> - <Job Title> - CV.pdf", without characters file systems
 * reject. A part that is empty once cleaned is left out.
 */
export function pdfFileName(name: string, jobTitle: string): string {
  const parts = [clean(name), clean(jobTitle)].filter((part) => part !== "");
  return [...parts, "CV"].join(" - ") + ".pdf";
}

/** RFC 5987 value: percent-encoded UTF-8, `'()` included. */
const encodeHeaderValue = (value: string) =>
  encodeURIComponent(value).replace(
    /['()]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** A download response for PDF bytes. */
export function pdfResponse(
  bytes: Uint8Array<ArrayBuffer>,
  fileName: string,
): Response {
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeHeaderValue(fileName)}`,
      // The CV holds personal data: no cache keeps a copy.
      "Cache-Control": "no-store",
    },
  });
}
