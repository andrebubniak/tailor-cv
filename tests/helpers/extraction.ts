import type { ProfileDraft } from "@/core/schemas/ai";
import type { ProfileContent } from "@/core/schemas/profile";

/** The extraction Claude would return for a stored profile (ids dropped). */
export function toExtraction(
  profile: ProfileContent,
  tagline: string,
): ProfileDraft {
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
