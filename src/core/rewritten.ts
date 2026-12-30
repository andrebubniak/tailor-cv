// Rewritten-line detection (spec §12): which CV lines differ from the profile,
// decided by code rather than by Claude.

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
 * The paths (see `cvTexts`) of the rewritten lines: the headline, a line citing
 * more than one source, and a line that differs from its single source of the
 * same kind.
 */
export function detectRewritten(
  profile: ProfileContent,
  gen: Generation,
): string[] {
  const sources = indexSources(profile);
  return cvTexts(gen)
    .filter(({ path, text, sourceIds }) => {
      if (path === "headline") return true;
      const [section = ""] = path.split(".");
      const kind = KIND_BY_SECTION.get(section);
      if (kind === undefined) return false;
      const [id, ...others] = new Set(sourceIds);
      if (others.length > 0) return true;
      const source = id === undefined ? undefined : sources.get(id);
      return (
        source?.kind === kind &&
        normalize(text) !== normalize(source.texts.join(" "))
      );
    })
    .map(({ path }) => path);
}
