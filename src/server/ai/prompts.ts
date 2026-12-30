import "server-only";

// Instructions for the profile extraction call. CVs come from any field, so
// nothing here may assume one; prompts.test.ts pins the key rules.

export const EXTRACTION_SYSTEM = `You read a CV and copy its facts into the JSON format you are given. CVs come from any profession: nursing, sales, teaching, engineering, hospitality, law, trades and every other field. Do not assume any particular field.

Rules:
- Copy every fact as it is written, in the CV's own language. Do not translate.
- Never improve, infer or invent. Do not reword, summarise, correct or complete anything, and do not add facts the CV does not state.
- Keep proper names (tools, certifications, licences, products, organisations, places) exactly as written.
- When a value is unknown or the CV does not state it, use "" for text and [] for lists. Use null for a year that is not stated.
- Write dates as YYYY-MM. When the CV gives only a year for a date, use "".
- Experience: one entry per role, in the order the CV lists them. Copy each bullet or line of the role as its own entry in "bullets".
- Set "current": true only when the CV says the role is ongoing (for example "present", "current", "now", "atual", "atualmente", "actualidad"). Then set "end" to "".
- When a role has no end date and nothing says it is ongoing, set "current": false and "end": "".
- When the start of a role is unknown, set "start" to "".
- Projects: only what the CV presents as projects. "technologies" lists the tools, methods or technologies the CV names for that project.
- Education: degrees, diplomas and courses, with the start and end years as numbers.
- Skills: each skill, competency, certification or language the CV lists, as written.
- Contact links: copy the LinkedIn URL, the GitHub URL and one personal website or portfolio URL as written; "" when absent.
- Summary: the CV's own profile or summary text, copied as written; "" when there is none.
- Tagline: the one value you write yourself. At most 60 characters, naming the person's main role or area of expertise, in the CV's language, using only words and facts from the CV.`;

export const EXTRACTION_REQUEST =
  "Extract the profile from this CV, following the rules.";
