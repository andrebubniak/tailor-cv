import "server-only";

import { z } from "zod";

import { buildCvDocument } from "@/core/cv-document";
import { AppError } from "@/core/errors";
import { GenerationSchema } from "@/core/schemas/ai";
import { evaluateGeneration } from "@/server/ai/generate";
import * as profiles from "@/server/db/profiles";
import { errorResponse } from "@/server/http/json-error";
import { pdfFileName, pdfResponse, renderCvPdf } from "@/server/pdf/render";

// The PDF of a result that is not saved yet (see README: The no-fabrication
// rule). The generation comes from the browser, so it is checked again
// against the stored profile before anything is rendered. No Claude call.

const BodySchema = z.object({
  profileId: z.uuid(),
  generation: GenerationSchema,
});

/** The JSON body, or AppError("invalid_input"). */
async function readBody(request: Request) {
  const json: unknown = await request.json().catch(() => undefined);
  const body = BodySchema.safeParse(json);
  if (!body.success) throw new AppError("invalid_input");
  return body.data;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const { profileId, generation } = await readBody(request);
    const profile = await profiles.get(profileId);
    if (!profile) throw new AppError("profile_missing");

    // The profile may have been edited since the CV was written.
    const { violations, rewritten } = evaluateGeneration(
      profile.content,
      generation,
    );
    if (violations.length > 0) throw new AppError("profile_changed");

    const doc = buildCvDocument(profile.content, generation, rewritten);
    const bytes = await renderCvPdf(doc);
    return pdfResponse(bytes, pdfFileName(doc.name, generation.job.title));
  } catch (error) {
    return errorResponse(error, "POST /api/cvs/pdf");
  }
}
