// Rewritten-line detection (see README: The no-fabrication rule): which CV
// lines differ from the profile, decided by code rather than by Claude.

import { normalize } from "@/core/normalize";
import type { Generation } from "@/core/schemas/ai";
import type { ProfileContent } from "@/core/schemas/profile";
import { cvTexts, indexSources } from "@/core/traceability";

// The kind of profile text each CV section rewrites. Skills are never listed,
// and the headline has no source of its own kind.
const KIND_BY_SECTION = new Map([
  ["summary", "summary"],
  ["experience", "bullet"],
  ["projects", "description"],
]);

/**
 * The paths (see `cvTexts`) of the rewritten lines: every line but a skill,
 * unless it cites exactly one source, of its own kind, and reads the same. A
 * project's source of its own kind is its own description.
 */
export function detectRewritten(
  profile: ProfileContent,
  gen: Generation,
): string[] {
  const sources = indexSources(profile);
  return cvTexts(gen)
    .filter(({ path, text, sourceIds }) => {
      const [section = "", entryId] = path.split(".");
      if (section === "skills") return false;
      const kind = KIND_BY_SECTION.get(section);
      const [id, ...others] = new Set(sourceIds);
      const source = id === undefined ? undefined : sources.get(id);
      const unchanged =
        kind !== undefined &&
        others.length === 0 &&
        source?.kind === kind &&
        (section !== "projects" || id === `${entryId}d`) &&
        normalize(text) === normalize(source.texts.join(" "));
      return !unchanged;
    })
    .map(({ path }) => path);
}
