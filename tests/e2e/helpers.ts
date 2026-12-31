import { readFileSync } from "node:fs";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";

// Shared steps for the end-to-end specs. Everything a spec creates goes
// through `created`, and whatever is still there after the test is deleted
// through the app's own delete flows, so the test database and storage/ end
// as they started.

// Playwright runs from the repo root (npm run test:e2e) and loads these files
// as CommonJS, so paths start from the working directory.
const FIXTURES = join(process.cwd(), "tests", "fixtures");

export const cvFile = (name: string) => join(FIXTURES, "files", name);

/** A sample job description, as a person would paste it. */
export const jobDescription = (name: string) =>
  readFileSync(join(FIXTURES, "jds", `${name}.txt`), "utf8")
    .replace(/\r\n/g, "\n")
    .trim();

/**
 * A profile name no earlier run can have left behind: the specs never assume
 * an empty database.
 */
export const uniqueName = (base: string) =>
  `${base} ${Date.now().toString(36)}`;

/** The link to a saved CV, e.g. its card on My CVs. */
export const cvLink = (page: Page, id: string) =>
  page.locator(`a[href="/cvs/${id}"]`);

/** The link to a profile, e.g. its card on Profiles. */
export const profileLink = (page: Page, id: string) =>
  page.locator(`a[href="/profiles/${id}"]`);

export const VIEWPORTS = [
  { name: "mobile", width: 360, height: 800 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

export type Created = {
  profiles: Set<string>;
  cvs: Set<string>;
};

export const test = base.extend<{ created: Created }>({
  // Not named `use`: the React hooks lint rule would read it as a hook.
  created: async ({ browser }, provide) => {
    const created: Created = { profiles: new Set(), cvs: new Set() };
    await provide(created);
    if (created.profiles.size === 0 && created.cvs.size === 0) return;
    // A fresh page, so a test that ended mid-dialog cannot block clean-up.
    const context = await browser.newContext({ locale: "en-US" });
    const page = await context.newPage();
    try {
      for (const id of created.cvs) await deleteCv(page, id);
      for (const id of created.profiles) await deleteProfile(page, id);
    } finally {
      await context.close();
    }
  },
});

export { expect };

/** The id in the current URL, e.g. /cvs/<id>. */
export function idInUrl(page: Page): string {
  const id = UUID.exec(new URL(page.url()).pathname)?.[0];
  if (id === undefined) throw new Error(`No id in ${page.url()}`);
  return id;
}

/** Fills step 1 of New profile and starts the analysis. */
export async function uploadCv(page: Page, name: string, file: string) {
  await page.goto("/profiles/new");
  await page.getByLabel("Profile name").fill(name);
  await page.getByLabel("Choose file").setInputFiles(cvFile(file));
  await expect(page.getByText(file, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Analyze CV" }).click();
}

/** Saves the review form and returns the new profile's id from its card. */
export async function saveReviewedProfile(
  page: Page,
  name: string,
  created: Created,
): Promise<string> {
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page).toHaveURL(/\/profiles$/);
  const card = page.getByRole("link").filter({
    has: page.getByRole("heading", { name, exact: true }),
  });
  await expect(card).toBeVisible();
  const href = await card.getAttribute("href");
  const id = UUID.exec(href ?? "")?.[0];
  if (id === undefined) throw new Error(`No id in the card link ${href}`);
  created.profiles.add(id);
  return id;
}

/** Creates a profile from a sample CV through the whole New profile flow. */
export async function createProfile(
  page: Page,
  created: Created,
  { name, file }: { name: string; file: string },
): Promise<string> {
  await uploadCv(page, name, file);
  await expect(
    page.getByText(`We filled this from ${file}.`, { exact: false }),
  ).toBeVisible();
  return saveReviewedProfile(page, name, created);
}

/** Fills New CV step 1 with the mouse and generates. */
export async function startCv(
  page: Page,
  profileName: string,
  jd: string,
): Promise<void> {
  await page.goto("/cvs/new");
  await page
    .getByRole("radio", { name: new RegExp(`^${profileName} — `) })
    .check();
  await page.getByLabel("2. Paste the job description").fill(jd);
  await page.getByRole("button", { name: "Generate CV" }).click();
}

/** Saves the results on screen and returns the saved CV's id. */
export async function saveResults(
  page: Page,
  created: Created,
): Promise<string> {
  await page.getByRole("button", { name: "Save to My CVs" }).click();
  await expect(page).toHaveURL(/\/cvs\/[0-9a-f-]{36}$/);
  const id = idInUrl(page);
  created.cvs.add(id);
  return id;
}

/** Opens a page by URL; false when it is the app's 404. */
async function open(page: Page, path: string): Promise<boolean> {
  const response = await page.goto(path);
  return response !== null && response.status() !== 404;
}

/** Deletes a saved CV through its Delete CV dialog, if it still exists. */
export async function deleteCv(page: Page, id: string): Promise<void> {
  if (!(await open(page, `/cvs/${id}`))) return;
  await page.getByRole("button", { name: "Delete CV" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(page).toHaveURL(/\/cvs$/);
}

/** Deletes a profile through its Delete profile dialog, if it still exists. */
export async function deleteProfile(page: Page, id: string): Promise<void> {
  if (!(await open(page, `/profiles/${id}`))) return;
  await page.getByRole("button", { name: "Delete profile" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(page).toHaveURL(/\/profiles$/);
}

/** Axe finds nothing on the page as it is now. */
export async function expectAccessible(page: Page, label: string) {
  // @axe-core/playwright resolves its own playwright-core, a newer copy than
  // the test runner's; the Page is the same object at run time.
  const axePage = page as unknown as AxePage;
  const { violations } = await new AxeBuilder({ page: axePage }).analyze();
  const summary = violations.map(
    ({ id, help, nodes }) =>
      `${id}: ${help} (${nodes.map(({ target }) => target.join(" ")).join(", ")})`,
  );
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

/** Nothing on the page is wider than the window. */
export async function expectNoHorizontalScroll(page: Page, label: string) {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(
    widths.scroll,
    `${label} scrolls sideways (${widths.scroll} > ${widths.client})`,
  ).toBeLessThanOrEqual(widths.client);
}
