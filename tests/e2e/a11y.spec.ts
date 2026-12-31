import type { Locator, Page } from "@playwright/test";

import {
  createProfile,
  cvLink,
  deleteCv,
  deleteProfile,
  expect,
  expectAccessible,
  expectNoHorizontalScroll,
  idInUrl,
  profileLink,
  saveReviewedProfile,
  jobDescription,
  saveResults,
  startCv,
  test,
  uniqueName,
  uploadCv,
  VIEWPORTS,
  type Created,
} from "./helpers";

/** Any page title: the CV detail page is titled with the job's own title. */
const ANY_TITLE = /^.+ · TailorCV$/;

/**
 * The page as it is now has its title, fits the window and has no axe
 * violations. `title` is the page's own part of "<title> · TailorCV".
 */
async function check(page: Page, label: string, title: string | RegExp) {
  // Next.js streams the <title> from generateMetadata into the page after
  // the first HTML (and after a client navigation), so axe waits for it.
  await expect(page, `title of ${label}`).toHaveTitle(
    typeof title === "string" ? `${title} · TailorCV` : title,
  );
  // Let fonts and layout settle before measuring.
  await page.evaluate(() => document.fonts.ready);
  await expectNoHorizontalScroll(page, label);
  await expectAccessible(page, label);
}

for (const viewport of VIEWPORTS) {
  test.describe(`every page at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test(`is accessible and fits (${viewport.name})`, async ({
      page,
      created,
    }) => {
      test.setTimeout(180_000);
      const name = uniqueName("Frontend");
      await visitPagesAsFound(page);
      const profileId = await visitProfilePages(page, created, name);
      await visitCvPages(page, created, name, profileId);
    });
  });
}

/**
 * The three sections before this test adds anything: their empty states on an
 * empty test database.
 */
async function visitPagesAsFound(page: Page) {
  await page.goto("/profiles");
  const profiles = await page
    .locator('main a[href^="/profiles/"]:not([href="/profiles/new"])')
    .count();
  await check(page, "Profiles", "Profiles");
  await page.goto("/cvs");
  const cvs = await page
    .locator('main a[href^="/cvs/"]:not([href="/cvs/new"])')
    .count();
  await check(page, "My CVs", "My CVs");
  if (profiles > 0 || cvs > 0) {
    // The run never empties the database, so say what this pass missed.
    test.info().annotations.push({
      type: "empty states not scanned",
      description: `The test database already held ${profiles} profile(s) and ${cvs} saved CV(s), so the empty Profiles, My CVs and New CV states were not checked.`,
    });
  }
  await page.goto("/cvs/new");
  await check(page, "New CV", "New CV");
  await page.goto("/no-such-page");
  await check(page, "404", "Page not found");
  await page.goto("/cvs/00000000-0000-4000-8000-000000000000");
  await check(page, "CV not found", "Page not found");
}

async function visitProfilePages(page: Page, created: Created, name: string) {
  await page.goto("/profiles/new");
  await check(page, "New profile, upload", "New profile");
  await page.getByRole("button", { name: "Analyze CV" }).click();
  await expect(page.getByText("Enter a profile name.")).toBeVisible();
  await check(page, "New profile, upload errors", "New profile");
  await page.getByLabel("Profile name").fill("Checks");
  await page.getByLabel("Choose file").setInputFiles({
    name: "notes.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("plain text"),
  });
  await check(page, "New profile, wrong file type", "New profile");

  // The analyze step, held on its error so it can be scanned.
  await uploadCv(page, "Checks", "zip-renamed.docx");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await check(page, "New profile, analyze error", "New profile");

  await uploadCv(page, name, "jane-example-cv.pdf");
  await expect(page.getByText("We filled this from")).toBeVisible();
  await check(page, "New profile, review", "New profile");
  await page
    .getByRole("button", { name: "Edit Software Developer · Example Corp" })
    .click();
  await check(page, "New profile, review with an open item", "New profile");
  await page.getByRole("button", { name: "Done" }).first().click();
  const profileId = await saveReviewedProfile(page, name, created);
  await check(page, "Profiles, one profile", "Profiles");

  await profileLink(page, profileId).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Edit profile",
  );
  await check(page, "Edit profile", `Edit ${name}`);
  await page.getByLabel("Full name").fill("");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Fill in this field.").first()).toBeVisible();
  await check(page, "Edit profile, errors", `Edit ${name}`);
  await page.reload();
  await page.getByRole("button", { name: "Delete profile" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await check(page, "Edit profile, delete dialog", `Edit ${name}`);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  return profileId;
}

async function visitCvPages(
  page: Page,
  created: Created,
  name: string,
  profileId: string,
) {
  await page.goto("/cvs/new");
  await check(page, "New CV, job details", "New CV");
  await page.getByRole("button", { name: "Generate CV" }).click();
  await expect(
    page.getByText("Paste at least 50 characters of the job description."),
  ).toBeVisible();
  await check(page, "New CV, job details errors", "New CV");

  // The generating step, held on its error: no fixture matches this job.
  await startCv(
    page,
    name,
    "A job description that no recorded answer matches, written for this check.",
  );
  await expect(
    page.getByRole("button", { name: "Back to job details" }),
  ).toBeVisible();
  await check(page, "New CV, generating error", "New CV");

  await startCv(page, name, jobDescription("frontend-en"));
  await expect(
    page.getByRole("button", { name: "Save to My CVs" }),
  ).toBeVisible();
  await check(page, "Results", "New CV");
  await page.getByRole("button", { name: "Edit job details" }).click();
  await check(page, "Results, editing job details", "New CV");
  await page.getByRole("button", { name: "Done" }).click();

  const cvId = await saveResults(page, created);
  await check(page, "CV detail", ANY_TITLE);
  await page.getByRole("button", { name: "Delete CV" }).click();
  await check(page, "CV detail, delete dialog", ANY_TITLE);
  await page.keyboard.press("Escape");

  await page.goto("/cvs");
  await check(page, "My CVs, one CV", "My CVs");
  await page.goto("/cvs/new");
  await check(page, "New CV, with a profile", "New CV");

  await deleteCv(page, cvId);
  await deleteProfile(page, profileId);
}

/** Presses Tab until `target` has focus; fails after `max` presses. */
async function tabTo(page: Page, target: Locator, max = 40) {
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) {
      await expectFocusVisible(page);
      return;
    }
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/**
 * The focused control shows a ring: its own outline, or that of the label
 * that wraps a visually hidden input.
 */
async function expectFocusVisible(page: Page) {
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (el === null) return null;
    const holders = [el, el.closest("label")].filter(
      (node): node is HTMLElement => node !== null,
    );
    return holders.some((node) => {
      const style = getComputedStyle(node);
      return (
        style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2
      );
    });
  });
  expect(ring, "the focused control shows a focus ring").toBe(true);
}

test("the CV flow works with the keyboard alone", async ({ page, created }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const name = uniqueName("Frontend");
  const profileId = await createProfile(page, created, {
    name,
    file: "jane-example-cv.pdf",
  });

  await page.goto("/cvs/new");
  const radio = page.getByRole("radio", { name: new RegExp(`^${name} — `) });
  await tabTo(page, radio);
  await page.keyboard.press("Space");
  await expect(radio).toBeChecked();

  const description = page.getByLabel("2. Paste the job description");
  await tabTo(page, description);
  await page.keyboard.type(jobDescription("frontend-en"));
  await tabTo(page, page.getByRole("button", { name: "Generate CV" }));
  await page.keyboard.press("Enter");

  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Frontend Developer · Acme Labs");

  await tabTo(page, page.getByRole("button", { name: "Edit job details" }));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByLabel("Job title"));
  await page.keyboard.press("End");
  await page.keyboard.type(" II");
  await tabTo(page, page.getByRole("button", { name: "Done" }));
  await page.keyboard.press("Enter");
  await expect(heading).toHaveText("Frontend Developer II · Acme Labs");
  // Focus is back on the button that opened the editor.
  await expect(
    page.getByRole("button", { name: "Edit job details" }),
  ).toBeFocused();

  await tabTo(page, page.getByRole("button", { name: "Save to My CVs" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/cvs\/[0-9a-f-]{36}$/);
  const cvId = idInUrl(page);
  created.cvs.add(cvId);
  await expect(heading).toHaveText("Frontend Developer II · Acme Labs");

  await tabTo(page, page.getByRole("button", { name: "Download PDF" }));
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.keyboard.press("Enter"),
  ]);
  expect(download.suggestedFilename()).toBe(
    "Jane Example - Frontend Developer II - CV.pdf",
  );

  await tabTo(page, page.getByRole("button", { name: "Delete CV" }));
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    dialog.getByRole("button", { name: "Delete", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/cvs$/);
  await expect(cvLink(page, cvId)).toHaveCount(0);

  await deleteProfile(page, profileId);
});
