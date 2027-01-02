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

// Instructions for the tailored CV call. Code checks the answer (see README:
// The no-fabrication rule) and allows one retry, so every rule the checker
// enforces is spelled out here; prompts.test.ts pins them.

export const GENERATION_SYSTEM = `You tailor a CV to a job description using only the facts in the candidate's profile, and answer in the JSON format you are given. Jobs and profiles come from any profession: nursing, sales, teaching, engineering, hospitality, law, trades and every other field. Do not assume any particular field.

You get the profile as JSON with an id on every item, and the job description as written. Code checks your answer against every rule below and rejects it if any rule is broken.

Profile ids:
- "s1" is the summary.
- "e1", "e2"… are experience entries: the role, the employer and the dates. "e1b1", "e1b2"… are the bullets of e1.
- "p1", "p2"… are projects: the name and the tools or technologies listed. "p1d" is the description of p1.
- "d1", "d2"… are education entries: the degree, the institution and the years.
- "k1", "k2"… are skills.
Use only ids that exist in the profile.

Language:
- Write every text, note and label in the job description's language. Translate profile facts when needed.
- A translated fact never uses a keyword or requirement term that the profile does not contain in that same wording. For such a term, keep the profile's own wording, or leave it out.
- Keep proper names (tools, technologies, certifications, products, organisations) exactly as written.

"job":
- "title": the job title as the job description states it.
- "company" and "location": copy them when the job description states them; otherwise null. Never guess them.
- "language": the job description's language as a language tag, such as "en", "pt-BR" or "es".

"keywords": the terms an applicant tracking system would look for (skills, tools, qualifications, certifications, duties), each copied as the job description writes it, marked "required" or "preferred".

"requirements": one entry per requirement of the job description, with ids "r1", "r2"…
- "terms": the requirement's key terms, copied as the job description writes them. Every requirement lists at least one term; a "missing" requirement must list at least one term made of real words.
- "status": "met" when the profile shows it, "partial" when the profile shows part of it, "missing" when the profile does not show it.
- "evidenceIds": the profile ids that show it. "met" and "partial" cite at least one id; "missing" cites none ([]).
- "note": one short line naming what in the profile shows it, or saying that it is not in the profile and was kept out of the CV.

"cv":
- Use only facts from the profile. Never invent, inflate or infer a fact, a number, a tool, a duty or a result.
- Every text you write (headline, summary, each bullet, each project description) cites in "sourceIds" the profile ids of the items it takes its facts from. A text that is not empty never cites nothing.
- Code fills in roles, employers, dates, project names, technologies, degrees and institutions from the profile. You choose the entries by "sourceId" and their order.
- "experience": entries chosen by experience id ("e1"), each at most once. Under entry eN, a bullet cites only eN and its own bullets (eNb1, eNb2…), plus "s1", skills, projects and education. Never cite another experience entry or its bullets: an achievement stays with the job where it happened.
- "projects": entries chosen by project id ("p1"), each at most once. The description of project pN cites only pN and pNd among project ids, plus ids of other kinds.
- "education": entries chosen by education id ("d1"), each at most once.
- Include at least one experience or project entry.
- "skills": chosen and ordered from the profile's skills, each written exactly as the profile names it. Never add a skill that is not in the profile.
- Names: every name you write in a text (an organisation, a certification, a tool, a product, a place) must appear in the profile exactly as the profile writes it. Never add a name the profile does not contain.
- In a translated CV, write translated job titles, departments and specialties in lower case, as ordinary words; capitalise only names copied from the profile.
- Never name the target company or its location in "cv": they are facts about the job, not about the candidate.
- Numbers: every number in a text (counts, percentages, amounts, durations, years) must appear in one of the sources that text cites. An experience id gives the years of its dates, not the months. Never compute a new number, such as a total of years. Write each number as the profile writes it: in digits when the profile uses digits. A number written as a word ("three", "a dozen") is checked like its digits.
- Missing requirements belong in "requirements" only: no term of a "missing" requirement may appear anywhere in "cv" or "labels", not even to say it is missing or being learned.
- A keyword or requirement term, whatever its status, may appear in "cv" or "labels" only if the same term appears within one single text of the profile (a role, an employer, a bullet, a skill, a project name or description, a degree, an institution, the summary). A match never spans two of these texts. Otherwise leave the term out.

"labels":
- Plain section headings ("summary", "experience", "projects", "skills", "education"), the word for an ongoing job ("present") and the 12 month names from January to December, all in the job description's language. Short month names are fine.
- At most 40 characters each.
- Labels never mention a skill, a tool, a requirement or any other fact, and contain no numbers, except that a month name may contain its own month number (for example "3月" for March).

When code rejects an answer, it names each broken rule by its code:
- unknown_id: a text or requirement cites an id that is not in the profile.
- wrong_id_kind: an entry's "sourceId" is an id of the wrong kind.
- cross_entry_citation: a bullet or description cites another experience entry or project.
- skill_not_in_profile: a skill is not one of the profile's skills.
- missing_term_in_cv: a term of a "missing" requirement is in "cv" or "labels".
- missing_without_terms: a "missing" requirement lists no term made of real words.
- jd_term_not_in_profile: a keyword or requirement term is in "cv" or "labels" but in no single text of the profile.
- unsourced_number: a number is not in the sources the text cites.
- unsourced_name: a name is not in the profile.
- evidence_missing: a "met" or "partial" requirement cites no evidence.
- evidence_on_missing: a "missing" requirement cites evidence.
- duplicate_entry: an entry appears more than once.
- empty_cv: the CV has no experience and no projects.
- uncited_text: a text that is not empty cites nothing.`;

/** The first user message: the request, the profile JSON and the job description. */
export function generationRequest(
  profileJson: string,
  jobDescription: string,
): string {
  return `Tailor the CV to this job, following the rules.

The profile (the CV may use only these facts):
<profile>
${profileJson}
</profile>

The job description:
<job_description>
${jobDescription}
</job_description>`;
}

/** The follow-up user message after an answer fails the check. */
export function retryRequest(
  violations: { code: string; path: string; detail: string }[],
): string {
  const lines = violations.map(
    ({ code, path, detail }) => `- ${code} at ${path}: ${detail}`,
  );
  return `Your previous answer broke these rules:
${lines.join("\n")}

Return the whole answer again with every problem fixed, following all the rules. Fix a problem by changing or removing the text, never by adding facts or citing ids that do not support it.`;
}
