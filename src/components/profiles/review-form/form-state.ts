import type { ProfileContentInput, ProfileForm } from "@/core/schemas/profile";

// What the review form edits: the profile in the shape of its inputs. Dates
// are a month and a year typed separately, years are text, and every item has
// a `key` for React that is not its profile id (new items have no id yet).

export type DateParts = { month: string; year: string };

export type EditorBullet = { key: string; id?: string; text: string };
export type EditorExperience = {
  key: string;
  id?: string;
  role: string;
  company: string;
  start: DateParts;
  end: DateParts;
  present: boolean;
  bullets: EditorBullet[];
};
export type EditorProject = {
  key: string;
  id?: string;
  name: string;
  technologies: string[];
  descriptionId?: string;
  description: string;
};
export type EditorEducation = {
  key: string;
  id?: string;
  degree: string;
  institution: string;
  startYear: string;
  endYear: string;
};
export type EditorSkill = { key: string; id?: string; name: string };
export type Contact = {
  fullName: string;
  email: string;
  phone: string;
  linkedin: string;
  github: string;
  portfolio: string;
};

export type EditorState = {
  name: string;
  tagline: string;
  contact: Contact;
  summary: string;
  experience: EditorExperience[];
  projects: EditorProject[];
  education: EditorEducation[];
  skills: EditorSkill[];
};

export const LIMITS = {
  name: 60,
  tagline: 60,
  fullName: 100,
  email: 254,
  phone: 40,
  link: 300,
  summary: 1200,
  bullet: 400,
  title: 120,
  tag: 40,
  technologies: 20,
  skills: 80,
  experience: 20,
  projects: 20,
  education: 10,
  bullets: 12,
} as const;

let lastKey = 0;
export const newKey = () => `item-${++lastKey}`;

/** The id of the control for a field path, e.g. "content.contact.email". */
export const fieldId = (path: string) => `field-${path.replaceAll(".", "-")}`;

const EMPTY_DATE: DateParts = { month: "", year: "" };
const YEAR_MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

// Anything that is not YYYY-MM (an unknown date) shows as empty.
function toParts(value: string | null): DateParts {
  const match = value === null ? null : YEAR_MONTH.exec(value);
  return match ? { year: match[1]!, month: match[2]! } : EMPTY_DATE;
}

/** Empty month and year: unknown (null). Partly filled: left for Save to flag. */
function fromParts({ month, year }: DateParts): string | null {
  const typed = year.trim();
  return month === "" && typed === "" ? null : `${typed}-${month}`;
}

const yearText = (year: number | null) => (year === null ? "" : String(year));

/** "" is unknown (null); anything but digits is left for Save to flag. */
function fromYearText(text: string): number | null {
  const typed = text.trim();
  if (typed === "") return null;
  return /^\d+$/.test(typed) ? Number(typed) : Number.NaN;
}

export const emptyExperience = (): EditorExperience => ({
  key: newKey(),
  role: "",
  company: "",
  start: EMPTY_DATE,
  end: EMPTY_DATE,
  present: false,
  bullets: [],
});
export const emptyProject = (): EditorProject => ({
  key: newKey(),
  name: "",
  technologies: [],
  description: "",
});
export const emptyEducation = (): EditorEducation => ({
  key: newKey(),
  degree: "",
  institution: "",
  startYear: "",
  endYear: "",
});

/** The form's starting state from a stored profile or an imported draft. */
export function toEditor(values: {
  name: string;
  tagline: string;
  content: ProfileContentInput;
}): EditorState {
  const { contact, summary, experience, projects, education, skills } =
    values.content;
  return {
    name: values.name,
    tagline: values.tagline,
    contact: {
      fullName: contact.fullName,
      email: contact.email,
      phone: contact.phone,
      linkedin: contact.links.linkedin ?? "",
      github: contact.links.github ?? "",
      portfolio: contact.links.portfolio ?? "",
    },
    summary: summary.text,
    experience: experience.map((item) => ({
      key: newKey(),
      id: item.id,
      role: item.role,
      company: item.company,
      start: toParts(item.start),
      // null is Present; "" (not stated) shows empty, not as a choice made.
      end: toParts(item.end),
      present: item.end === null,
      bullets: item.bullets.map((bullet) => ({ key: newKey(), ...bullet })),
    })),
    projects: projects.map((item) => ({
      key: newKey(),
      id: item.id,
      name: item.name,
      technologies: item.technologies,
      descriptionId: item.description.id,
      description: item.description.text,
    })),
    education: education.map((item) => ({
      key: newKey(),
      id: item.id,
      degree: item.degree,
      institution: item.institution,
      startYear: yearText(item.startYear),
      endYear: yearText(item.endYear),
    })),
    skills: skills.map((skill) => ({ key: newKey(), ...skill })),
  };
}

const withId = (id: string | undefined) => (id === undefined ? {} : { id });

/** What Save sends: the form state as ProfileForm values. */
export function fromEditor(
  state: EditorState,
): Pick<ProfileForm, "name" | "tagline" | "content"> {
  const { linkedin, github, portfolio } = state.contact;
  return {
    name: state.name,
    tagline: state.tagline,
    content: {
      contact: {
        fullName: state.contact.fullName,
        email: state.contact.email.trim(),
        phone: state.contact.phone,
        links: {
          ...(linkedin.trim() && { linkedin: linkedin.trim() }),
          ...(github.trim() && { github: github.trim() }),
          ...(portfolio.trim() && { portfolio: portfolio.trim() }),
        },
      },
      summary: { text: state.summary },
      experience: state.experience.map((item) => ({
        ...withId(item.id),
        role: item.role,
        company: item.company,
        start: fromParts(item.start),
        // Present → null; an end left empty stays "" (not stated).
        end: item.present ? null : (fromParts(item.end) ?? ""),
        bullets: item.bullets.map(({ id, text }) => ({ ...withId(id), text })),
      })),
      projects: state.projects.map((item) => ({
        ...withId(item.id),
        name: item.name,
        technologies: item.technologies,
        description: { ...withId(item.descriptionId), text: item.description },
      })),
      education: state.education.map((item) => ({
        ...withId(item.id),
        degree: item.degree,
        institution: item.institution,
        startYear: fromYearText(item.startYear),
        endYear: fromYearText(item.endYear),
      })),
      skills: state.skills.map(({ id, name }) => ({ ...withId(id), name })),
    },
  };
}

/** Moves the item at `from` to `to`, keeping the rest in order. */
export function move<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}
