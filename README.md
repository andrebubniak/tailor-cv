# TailorCV

Tailor your CV to a job description without inventing anything.

TailorCV is a local web app. You keep one or more **profiles**: versions of your
professional background, imported from an existing CV and reviewed by you. You
pick a profile, paste a job description, and Claude writes a CV for that job.
Code then checks every line against your profile before you see it. It works for
any job field: nursing, sales, teaching, engineering, hospitality and so on.

> [!WARNING]
> **AI can make mistakes — don't fully trust it; review every line before sending a CV.**

> [!NOTE]
> **Status:** every feature is built and covered by automated tests, which run
> against a local stand-in for the Claude API. A check against the real API is
> still to come. See [Status](#status).

<!-- Screenshots go here. -->

## Contents

- [The problem](#the-problem)
- [What TailorCV does](#what-tailorcv-does)
- [The no-fabrication rule](#the-no-fabrication-rule)
- [The ATS score](#the-ats-score)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Running locally](#running-locally)
- [Testing](#testing)
- [Continuous integration](#continuous-integration)
- [Privacy](#privacy)
- [Languages](#languages)
- [Status](#status)
- [License](#license)

## The problem

Tailoring a CV for every application is slow, and asking a chatbot to do it is
risky. Language models are good at sounding like the job ad. They are also
happy to add a certification you never earned, round "a ward of 12 beds" up to
"a ward of 30 beds", or move an achievement to a more impressive employer. A CV
with one invented line can cost you the job, and you may only find out in the
interview.

## What TailorCV does

1. **Import a profile.** Upload your CV as PDF or DOCX (up to 5 MB). Claude
   extracts it into a structured profile (contact details, experience,
   projects, education, skills), and you review and fix every field before
   saving. No profile is saved until you save. Keep as many profiles as you like,
   and edit or delete them later.
2. **Paste a job description.** Any field works. A registered nurse applying to
   an intensive care unit gets the same treatment as a developer applying to a
   software company: nothing in TailorCV is specific to tech jobs.
3. **Get three things back, streamed with real progress:**
   - a **tailored CV**, written in the job description's language, with every
     line that differs from your profile marked as rewritten, so you know what
     to check;
   - a **gap analysis**: each job requirement marked met, partial or missing,
     with a note on the profile items that back it up;
   - an **ATS score** with a full breakdown of how it was computed.
4. **Save it and download a PDF.** You can correct the job title, company and
   location before saving. Saved CVs are frozen snapshots, so editing a profile
   later never changes a CV you already sent. You can also download the PDF
   without saving.

## The no-fabrication rule

The rule: **every claim in a generated CV must come from your profile.** Asking
Claude nicely is not enough, so code enforces as much of the rule as it can,
and says plainly what it cannot check (see [Known limits](#known-limits)).

**Code renders the facts.** Your name, contact details, job titles, employers,
dates, project names, tools and technologies, degrees and institutions are
copied straight from your profile by the app
([`src/core/cv-document.ts`](src/core/cv-document.ts)). Claude never writes
them. It only chooses which entries to include and writes the sentences:
headline, summary, bullets and project descriptions.

**Every sentence cites its sources.** Each line Claude writes carries the ids of
the profile items it is based on. Before a result is shown, a pure, fully tested
checker ([`src/core/traceability.ts`](src/core/traceability.ts)) rejects it if
any of these is found:

| Violation code           | What it catches                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unknown_id`             | A line or a requirement cites an id that is not in the profile.                                                                                                                                                                                                                                                                                                                                                                                                             |
| `wrong_id_kind`          | A CV entry points at the wrong kind of item, for example a job entry that points at a skill.                                                                                                                                                                                                                                                                                                                                                                                |
| `cross_entry_citation`   | A line under one job or project cites a different job or project, which would move an achievement to another employer.                                                                                                                                                                                                                                                                                                                                                      |
| `skill_not_in_profile`   | A listed skill is not in your profile.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `missing_term_in_cv`     | A term of a requirement marked **missing** shows up in the CV anyway.                                                                                                                                                                                                                                                                                                                                                                                                       |
| `missing_without_terms`  | A requirement marked missing lists no terms, which would let it slip past the previous check.                                                                                                                                                                                                                                                                                                                                                                               |
| `jd_term_not_in_profile` | A keyword or requirement term Claude took from the job ad appears in the CV but nowhere in your profile.                                                                                                                                                                                                                                                                                                                                                                    |
| `unsourced_number`       | A number (`40%`, `12 beds`, `team of 6`) is not in the sources the line cites. Numbers are compared by value: `1,200`, `1.200` and `1200` match, and so do `1,5x` and `1.5x`, but `15` never matches `1.5` and `200k` never matches `200,000`. In English, Portuguese and Spanish CVs, the words for 2 to 20, "dozen" and "hundred" count as numbers too, so "twelve" must be backed by a `12` or a "twelve" in the sources, and the other way round. "One" is not checked. |
| `unsourced_name`         | A name Claude writes into a sentence (an employer, a certification, a tool, a product, a place) appears nowhere in your profile. Names are acronyms (`ACLS`), mixed-case words (`iOS`), words with letters and digits (`S3`) and capitalised words that do not start a sentence (`Lakemont Clinic`). The CV's own headings and month names, language names and weekdays are allowed.                                                                                        |
| `evidence_missing`       | A requirement claims to be met or partly met with no evidence.                                                                                                                                                                                                                                                                                                                                                                                                              |
| `evidence_on_missing`    | A requirement marked missing cites evidence.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `duplicate_entry`        | The same job, project or degree appears twice.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `empty_cv`               | The CV has no experience and no projects.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `uncited_text`           | A line cites nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

The term and number checks also run on the section headings and month names
Claude writes for the CV's language.

If the check fails, the app sends the list of problems back to Claude and asks
for a fix, once. If the second answer also fails, you get an error that lists
the problems, never an unchecked CV. Saving runs the check again: if the profile
was deleted in the meantime, or was edited so that it no longer backs every
line, the CV is not saved.

**Rewritten marks are decided by code**
([`src/core/rewritten.ts`](src/core/rewritten.ts)): a line is left unmarked
only when it cites a single profile item of its own kind and reads the same.
The headline, merged lines and translated lines are always marked.

### Known limits

The checker verifies ids, skills, the keyword and requirement terms Claude took
from the job ad, numbers, and the names Claude writes. It does not read the
sentences for every fact they state. These can pass the check:

- a reworded sentence that claims more than its source without a new name or
  number ("led the initiative" instead of "helped with it");
- a name that is somewhere in your profile, used in a line that cites another
  part of it: names are checked against the whole profile, not against the
  lines each sentence cites (numbers are checked against the cited lines);
- a claim made with lowercase common words ("a new ward", "a large client"),
  which are not names;
- a capitalised word that starts a sentence or list item, and a language
  name or weekday ("fluent in Spanish"), which the check allows;
- in German CVs, which capitalise every noun, a name written as an ordinary
  capitalised word: only acronyms, mixed-case words and words with digits are
  checked there;
- a number written in other words ("thirty", "a million"), or in words of a
  language other than English, Portuguese and Spanish;
- a number word joined by a hyphen to a word other than a unit of time or
  another number ("a twelve-bed unit"), which reads as an adjective like
  "two-factor".

Citations, Claude's instructions and the code-rendered facts reduce these
risks; they do not remove them. The rewritten marks show you which lines to
read most carefully. Hence the warning at the top: review every line before
you send a CV.

## The ATS score

The score is a **transparent heuristic, not any vendor's algorithm.** Claude
only lists the job's keywords. Code computes the score
([`src/core/ats.ts`](src/core/ats.ts)) from the finished CV:

| Part     | Weight | How it is scored                                                                                                                                                                     |
| -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Keywords | 60%    | Share of keyword weight found in the CV text. Required keywords weigh 2 and preferred ones weigh 1. A keyword listed twice counts once, at its higher weight. No keywords means 100. |
| Sections | 25%    | Contact (name plus email or phone), summary, experience, skills, education: one fifth each.                                                                                          |
| Format   | 15%    | Single column with no tables or images, a start date on every job, bullets of at most 400 characters, 250 to 1,000 words, no empty sections: one fifth each.                         |

**Total = round(0.60 × Keywords + 0.25 × Sections + 0.15 × Format)**

The result is labelled **Strong match** (85–100), **Good** (70–84) or
**Needs work** (0–69). Missing keywords are listed with required ones first.
Keywords are matched in the language they were extracted in, never translated.

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|POST job + profile id| R[Route handler]
  R -->|stream| C[Claude API]
  C -->|text deltas| T[Section tracker]
  T -->|real progress events| N[NDJSON stream]
  C -->|full JSON| V[Zod validation]
  V --> X[Traceability checker]
  X -->|violations: one retry| C
  X -->|clean| A[CV view-model + ATS score]
  A -->|result event| N
  N --> B
```

Importing a profile follows the same path without the checker: the uploaded
CV goes to Claude, the section tracker reports each part as it arrives, and the
validated draft opens in the review form.

- **Pure core** ([`src/core`](src/core)): schemas, normalisation, the section
  tracker, the traceability checker, rewritten-line detection, the CV
  view-model, the ATS score, upload checks and colour contrast. It has no I/O
  and no framework code, so it is tested directly with made-up fixtures.
- **Server I/O** ([`src/server`](src/server)): environment, database access,
  the Claude calls, file storage, the NDJSON stream and PDF rendering. Every
  module is server-only, so the API key never reaches the browser. The
  environment, database JSON and Claude output are parsed with Zod. Uploads are
  checked by extension, MIME type and file signature
  ([`src/core/files.ts`](src/core/files.ts)).
- **App** ([`src/app`](src/app), [`src/components`](src/components)): Next.js
  App Router pages rendered on the server, Server Actions for simple writes,
  and route handlers for the two streaming features and the PDF downloads.

Progress is real. The section tracker
([`src/core/json-sections.ts`](src/core/json-sections.ts)) reads Claude's JSON
as it streams and reports each section the moment it is complete, instead of
showing a timed progress bar.

```
.github/workflows/   CI
messages/            UI text (en, pt-BR)
prisma/              schema and migrations
src/app/             pages, Server Actions, API routes, global styles
src/components/      UI primitives, app shell, profile, CV and stream components
src/core/            pure logic and schemas
src/i18n/            locale detection
src/lib/             small shared helpers
src/server/          environment, database, Claude calls, files, PDF
tests/db/            database tests (separate config)
tests/e2e/           Playwright specs and the mock Claude API
tests/fixtures/      made-up people, job descriptions, recorded answers, sample files
tests/helpers/       shared test helpers
```

## Tech stack

| Area            | Choice                                            |
| --------------- | ------------------------------------------------- |
| Framework       | Next.js 16.4 (App Router), React 19.3             |
| Language        | TypeScript **6.0.3, pinned**, strict              |
| Styling         | Tailwind CSS 4.3                                  |
| Database        | PostgreSQL 16 with Prisma **7.10.1, pinned**      |
| Validation      | Zod 4.6                                           |
| AI              | Anthropic TypeScript SDK, model `claude-opus-5-5` |
| DOCX reading    | mammoth                                           |
| PDF output      | @react-pdf/renderer, with Inter embedded          |
| UI translations | next-intl                                         |
| Tests           | Vitest, Testing Library, Playwright with axe      |

Why the pins:

- **TypeScript 6.0.3**, because `typescript-eslint` supports versions below 6.1
  only. TypeScript 7 would break linting.
- **Prisma 7.10.1**, because npm's `latest` tag for Prisma points at an 8.0
  release candidate. The three Prisma packages are pinned to the same exact
  version so the CLI, client and PostgreSQL adapter always match.

**Known `npm audit` findings.** `npm audit` reports four high-severity issues,
all inside the Prisma 7.10.1 command-line tool. They do not affect TailorCV:

- [GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9) is
  in `mysql2`, the MySQL driver. TailorCV uses PostgreSQL and never loads it.
- [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) is a
  slow-regex issue in `effect`, which Prisma uses to read its own config file.
  That file is part of this repository, not user input.

npm's only automatic fix is Prisma 8, which would break the pin above. These
will go away once a patched Prisma 7 release is out.

## Running locally

You need **Node.js 24.15 or later**, **PostgreSQL 16** and an
[Anthropic API key](https://platform.claude.com/).

1. Create the two databases, one for the app and one for tests:

   ```sh
   createdb -U postgres tailor_cv
   createdb -U postgres tailor_cv_test
   ```

2. Copy `.env.example` to `.env` and fill it in:

   ```sh
   cp .env.example .env
   ```

   - `DATABASE_URL` and `DATABASE_URL_TEST`: replace `CHANGE_ME` with your
     PostgreSQL password. URL-encode special characters, for example `@`
     becomes `%40`.
   - `ANTHROPIC_API_KEY`: your API key. The app reads it from `.env` on the
     server only, and it never reaches the browser. The app starts without it,
     but importing or generating a CV then asks you to add the key and restart.

3. Install, create the tables and start the app:

   ```sh
   npm install
   npx prisma migrate dev
   npm run dev
   ```

   `npm install` also generates the Prisma client. Open
   <http://localhost:3000>, which takes you to your profiles. If that port is
   taken, Next.js picks the next free one and prints it; `npm run dev -- -p 3005`
   picks one yourself.

To check that a database is up to date with the migrations without changing
it, run `npx prisma migrate status`.

## Testing

No automated test calls the real Anthropic API or uses a real key. All test
data belongs to made-up people: Jane Example, a developer, and Maria Example, a
nurse.

| Script                 | What it does                                                                                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`             | Unit and component tests (Vitest). Needs no database. Claude is replaced by a fake that replays recorded answers.                                                     |
| `npm run test:db`      | Database tests against `DATABASE_URL_TEST`. Applies the migrations first, empties the tables before each test, and refuses to run if it would touch the app database. |
| `npm run test:e2e`     | End-to-end tests (Playwright, Chromium). See below.                                                                                                                   |
| `npm run lint`         | ESLint                                                                                                                                                                |
| `npm run typecheck`    | `tsc --noEmit`                                                                                                                                                        |
| `npm run format:check` | Prettier                                                                                                                                                              |
| `npm run fixtures`     | Regenerates the sample PDF and DOCX files in `tests/fixtures/files`. The generated files are committed.                                                               |

**End-to-end tests.** `npm run test:e2e` builds the app and starts it on port
**3100** against `DATABASE_URL_TEST`. A small mock of the Claude API
([`tests/e2e/mock-anthropic.ts`](tests/e2e/mock-anthropic.ts)) runs on port
**4010** and streams recorded answers; the app reaches it because the SDK
honours `ANTHROPIC_BASE_URL`, so no app code changes for tests. The test run
reads only the two database URLs from `.env`, and the app under test gets a
dummy key. On a fresh clone, install the browser once first with
`npx playwright install chromium`. Set `E2E_SKIP_BUILD=1` to start an app you have already built with
`npm run build`.

The specs cover importing a profile from a developer's CV and a nurse's CV,
editing and deleting it, generating, editing, saving, downloading and deleting
a CV, upload errors (a text file named `.pdf`, a zip named `.docx`, a file over
5 MB), the Portuguese interface, a keyboard-only pass, and an axe scan plus a
no-horizontal-scroll check of every page at 360 px and 1440 px wide.

The tests apply migrations but never wipe the test database, so they pass on a
database that already holds data: each test removes what it created, through
the app. The run also fails if it leaves `storage/` changed, apart from pending
uploads over 24 hours old, which the app cleans up itself (printed as a note).

## Continuous integration

[GitHub Actions](.github/workflows/ci.yml) runs on every push, on Ubuntu with
Node 24 and a PostgreSQL 16 service: install, generate the Prisma client, apply
the migrations to the test database, then lint, format check, type check, unit
tests, database tests, one production build, and the end-to-end tests against
that build (`E2E_SKIP_BUILD=1`). CI has no Anthropic key; every Claude call
goes to the mock. The Playwright report is uploaded when a run fails.

## Privacy

TailorCV runs on your machine only. There are no accounts and no hosting.

- Profiles and saved CVs live in your local PostgreSQL.
- Uploaded CVs are stored on disk under `storage/`, which is gitignored and
  never served by the web app. A new upload is written to
  `storage/uploads/pending/` before it is analysed. It is deleted if the
  analysis fails. When you save the profile it moves to `storage/uploads/`; a
  profile keeps only its latest file, and deleting the profile deletes it. If
  you leave the review without saving, the pending file stays until a later
  import, which deletes pending files older than 24 hours.
- Your data leaves your machine only to go to the Anthropic API:
  - **importing a profile** sends the uploaded CV, contact details included,
    since Claude reads them from it: a PDF as it is, a DOCX converted to HTML
    first;
  - **generating a CV** sends the profile's summary, experience, projects,
    education and skills, and the job description. Your name and contact
    details are not sent: code adds them to the CV.
- PDFs are rendered on your machine.

## Languages

The interface is available in English and Brazilian Portuguese. It follows your
browser's preferred language, and you can switch with the language selector in
the header. Your choice is kept in a cookie. Generated CVs and gap analyses are
always written in the language of the job description, whatever the interface
language.

## Status

| Part                                                            | State                    |
| --------------------------------------------------------------- | ------------------------ |
| Core logic: checker, ATS score, rewritten marks, CV view-model  | Done                     |
| Database, file storage, PDF rendering                           | Done                     |
| Claude calls: profile import and CV generation, streamed        | Done, tested with a mock |
| Screens: profiles, new CV, results, My CVs, CV detail, PDF      | Done                     |
| English and Portuguese interface                                | Done                     |
| Unit, component, database and end-to-end tests; CI on each push | Done                     |
| Check of both AI features against the real Anthropic API        | Not yet run              |
| Screenshots in this README                                      | To come                  |

## License

[MIT](LICENSE) © 2026 André Bubniak
