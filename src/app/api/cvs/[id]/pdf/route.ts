import "server-only";

import { buildCvDocument } from "@/core/cv-document";
import { AppError } from "@/core/errors";
import * as cvs from "@/server/db/cvs";
import { errorResponse } from "@/server/http/json-error";
import { pdfFileName, pdfResponse, renderCvPdf } from "@/server/pdf/render";

// The PDF of a saved CV. Built from its frozen snapshot only: the profile may
// have been edited or deleted since it was saved.

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await params;
    const saved = await cvs.get(id);
    if (!saved) throw new AppError("not_found");

    const { profile, generation, rewritten } = saved.snapshot;
    const doc = buildCvDocument(profile, generation, rewritten);
    const bytes = await renderCvPdf(doc);
    return pdfResponse(bytes, pdfFileName(doc.name, generation.job.title));
  } catch (error) {
    return errorResponse(error, "GET /api/cvs/[id]/pdf");
  }
}
