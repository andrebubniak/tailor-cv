# TailorCV

Tailor your CV to a job description without inventing anything.

TailorCV is a local web app. You keep one or more **profiles**: versions of your
professional background, imported from an existing CV and reviewed by you. You pick a profile,
paste a job description, and Claude writes a CV for that job. Code then checks
every line against your profile before you see it.

> [!WARNING]
> **AI can make mistakes. Don't fully trust it; review every line before sending a CV.**

> [!NOTE]
> **Status: work in progress.** The core logic, data layer and app shell are
> built and tested. The AI calls, upload flow and screens are being built
> next. See [Status](#status) for what works today.

<!-- Screenshots go here once the screens are built. -->

## Contents

- [The problem](#the-problem)
- [What TailorCV does](#what-tailorcv-does)
- [The no-fabrication rule](#the-no-fabrication-rule)
- [The ATS score](#the-ats-score)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Running locally](#running-locally)
- [Testing](#testing)
- [Privacy](#privacy)
- [Languages](#languages)
- [Status](#status)
- [License](#license)

## The problem

Tailoring a CV for every application is slow, and asking a chatbot to do it is
risky. Language models are good at sounding like the job ad. They are also
happy to add a framework you never used, round "a team of 4" up to "a team of
10", or move an achievement to a more impressive employer. A CV with one
invented line can cost you the job, and you may only find out in the interview.

## What TailorCV does

1. **Import a profile.** Upload your CV as PDF or DOCX. Claude extracts it into a
   structured profile (experience, projects, education, skills), and you review
   and fix every field before saving. Keep as many profiles as you like.
2. **Paste a job description.** Any field works: nursing, sales, engineering,
   teaching. Nothing in TailorCV is specific to tech jobs.
3. **Get three things back, streamed with real progress:**
   - a **tailored CV**, written in the job description's language, with lines
     Claude reworded marked as rewritten so you know what to check;
   - a **gap analysis**: each job requirement marked met, partial or missing,
     with links to the profile items that back it up;
   - an **ATS score** with a full breakdown of how it was computed.
4. **Save it and download a PDF.** Saved CVs are frozen snapshots, so editing a
   profile later never changes a CV you already sent.

## The no-fabrication rule

The rule: **every claim in a generated CV must come from your profile.** A prompt
asking Claude nicely is not enough, so the rule is enforced in code.

**Code renders the facts.** Your name, contact details, job titles, employers,
dates, project names, tools and technologies, degrees and institutions are
copied straight from your profile by the app. Claude never writes them. It only
chooses which entries to include and writes the sentences: headline, summary,
bullets and project descriptions.

**Every sentence cites its sources.** Each line Claude writes carries the ids of
the profile items it is based on. Before a result is shown, a pure, fully tested
checker ([`src/core/traceability.ts`](src/core/traceability.ts)) rejects it if:

- it cites an id that doesn't exist, or one of the wrong kind;
- a line cites nothing;
- a skill isn't in your profile;
- a requirement marked **missing** shows up in the CV anyway;
- a term from the job ad appears in the CV but nowhere in your profile;
- a number (`40%`, `10k users`, `team of 6`) isn't in the sources the line
  cites. Numbers are compared by value, so `10,000` and `10k` match but `15`
  never matches `1.5`;
- a line under one job or project cites a different job or project, which
  would move an achievement to the wrong employer;
- a requirement claims to be met without evidence, or an entry is duplicated.

The same checks also run on the section headings and month names Claude writes
for the CV's language.

If the check fails, the app asks Claude to fix the listed problems once. If the
second answer also fails, you get an error, never an unchecked CV.

**Known limits.** The checker verifies ids, named facts, terms and numbers. It
cannot judge every paraphrase. A reworded sentence that adds a claim with no
name and no number ("led the initiative" instead of "helped with it") will not
be caught by code. The citation rules and the prompt are the defence there, and
the rewritten marks show you where to look. Hence the warning at the top:
**review every line before you send a CV.**

## The ATS score

The score is a **transparent heuristic, not any vendor's ATS algorithm.** It is
computed by code ([`src/core/ats.ts`](src/core/ats.ts)) from the finished CV:

| Part     | Weight | How it is scored                                                                                                                             |
| -------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Keywords | 60%    | Job keywords found in the CV text. Required keywords weigh 2 and preferred ones weigh 1. Duplicates count once. No keywords means 100.       |
| Sections | 25%    | Contact (name plus email or phone), summary, experience, skills, education: one fifth each.                                                  |
| Format   | 15%    | Single column with no tables or images, a start date on every job, bullets of at most 400 characters, 250 to 1,000 words, no empty sections. |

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
  A --> N
  N --> B
```

- **Pure core** ([`src/core`](src/core)): schemas, normalisation, the
  traceability checker, rewritten-line detection, the CV view-model, the ATS
  score and upload validation. It has no I/O and no framework code, so it is
  tested directly with made-up fixtures.
- **Server I/O** ([`src/server`](src/server)): environment, database access and,
  later, the Claude calls, file storage and PDF rendering. Everything that
  crosses a boundary (environment, database JSON, Claude output, uploads) is
  parsed with Zod.
- **App** ([`src/app`](src/app), [`src/components`](src/components)): Next.js
  App Router pages, Server Actions for simple writes, and route handlers for the
  two streaming features.

Progress is real. The section tracker
([`src/core/json-sections.ts`](src/core/json-sections.ts)) reads Claude's JSON
as it streams and reports each section the moment it is complete, instead of
showing a fake progress bar.

```
prisma/              schema and migrations
messages/            UI text (en, pt-BR)
src/app/             routes, layout, Server Actions, global styles
src/components/      UI components (app shell, icons)
src/core/            pure logic and schemas
src/i18n/            locale detection
src/server/          environment and database layer
tests/db/            database tests (separate config)
tests/fixtures/      made-up people, job descriptions and sample files
```

## Tech stack

| Area            | Choice                                            |
| --------------- | ------------------------------------------------- |
| Framework       | Next.js 16 (App Router), React 19                 |
| Language        | TypeScript **6.0.3, pinned**, strict              |
| Styling         | Tailwind CSS 4                                    |
| Database        | PostgreSQL 16 with Prisma **7.10.1, pinned**      |
| Validation      | Zod 4                                             |
| AI              | Anthropic TypeScript SDK, model `claude-opus-5-5` |
| PDF output      | @react-pdf/renderer                               |
| UI translations | next-intl                                         |
| Tests           | Vitest, Testing Library, Playwright with axe      |

Why the pins:

- **TypeScript 6.0.3**, because `typescript-eslint` supports versions below 6.1
  only. TypeScript 7 would break linting.
- **Prisma 7.10.1**, because npm's `latest` tag for Prisma points at an 8.0
  release candidate. The three Prisma packages are pinned to the same exact
  version so the CLI, client and PostgreSQL adapter always match.

## Running locally

You need **Node.js 24.15 or later** and **PostgreSQL 16**.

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
   - `ANTHROPIC_API_KEY`: a key from the
     [Claude Console](https://platform.claude.com/). The app reads the key from
     `.env` only, and it never reaches the browser.

3. Install, create the tables and start the app:

   ```sh
   npm install
   npx prisma migrate dev
   npm run dev
   ```

   `npm install` also generates the Prisma client. Open
   <http://localhost:3000>. If that port is taken, Next.js picks the next free
   one and prints it. While the screens are being built, the home page
   redirects to `/profiles`, which still shows "not found".

If `npm run test:db` ever fails because the test database's migrations are out
of date, rebuild that database. Run this with `DATABASE_URL` pointing at the
**test** database:

```sh
npx prisma migrate reset --force
```

## Testing

No automated test calls the real Anthropic API or uses a real key. All test
data belongs to made-up people (Jane Example, a developer, and Maria Example, a
nurse).

| Script                 | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`             | Unit and component tests (Vitest). Needs no database.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `npm run test:db`      | Database tests against `DATABASE_URL_TEST`. Applies migrations first, empties the tables before each test, and never touches the app database.                                                                                                                                                                                                                                                                                                                               |
| `npm run test:e2e`     | End-to-end tests (Playwright, Chromium). Builds the app and starts it on port 3100 against `DATABASE_URL_TEST`, with the SDK pointed through `ANTHROPIC_BASE_URL` at a local mock of the Claude API on port 4010 (`tests/e2e/mock-anthropic.ts`) that replays recorded answers. Each test deletes what it created, through the app, and the run fails if `storage/` changed, except for pending uploads over 24 hours old that the app cleans up itself (printed as a note). |
| `npm run lint`         | ESLint                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `npm run typecheck`    | `tsc --noEmit`                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `npm run format:check` | Prettier                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `npm run fixtures`     | Regenerates the sample PDF and DOCX files in `tests/fixtures/files`. The generated files are committed.                                                                                                                                                                                                                                                                                                                                                                      |

## Privacy

TailorCV runs on your machine only. There are no accounts and no hosting.
Profiles and saved CVs live in your local PostgreSQL. Uploaded CVs are stored on
disk in `storage/`, which is gitignored and never served by the web app. The only
data that leaves your machine is what TailorCV sends to the Anthropic API: the CV
you upload, your profile and the job description.

## Languages

The interface is available in English and Brazilian Portuguese. It follows your
browser's preferred language, and you can switch with the language selector in
the header. Your choice is kept in a cookie. Generated CVs are always written in
the language of the job description, whatever the interface language.

## Status

| Part                                                          | State       |
| ------------------------------------------------------------- | ----------- |
| App shell, navigation, language switch                        | Done        |
| Schemas, normalisation, traceability checker, rewritten marks | Done        |
| CV view-model, ATS score, upload validation                   | Done        |
| Database schema and data layer                                | Done        |
| Claude calls (profile import, CV generation)                  | In progress |
| Screens (profiles, new CV, results, saved CVs), PDF download  | Planned     |
| End-to-end tests and CI                                       | Planned     |

## License

[MIT](LICENSE) © 2026 André Bubniak
