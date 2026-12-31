import { readFile } from "node:fs/promises";

import type { Page } from "@playwright/test";

import {
  createProfile,
  cvLink,
  deleteProfile,
  expect,
  jobDescription,
  saveResults,
  startCv,
  test,
  uniqueName,
} from "./helpers";

/** Clicks Download PDF and returns what the route sent and what was saved. */
async function downloadPdf(page: Page, route: RegExp) {
  const [response, download] = await Promise.all([
    page.waitForResponse((response) =>
      route.test(new URL(response.url()).pathname),
    ),
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download PDF" }).click(),
  ]);
  const body = await response.body();
  const saved = await readFile(await download.path());
  return { response, body, saved, fileName: download.suggestedFilename() };
}

test("generates, edits, saves, downloads and deletes a CV", async ({
  page,
  created,
}) => {
  const name = uniqueName("Frontend");
  const profileId = await createProfile(page, created, {
    name,
    file: "jane-example-cv.pdf",
  });

  await startCv(page, name, jobDescription("frontend-en"));
  await expect(
    page.getByRole("heading", { level: 1, name: "Generating your CV" }),
  ).toBeVisible();
  // The subtitle fills in once the job has been read.
  await expect(page.getByText("Frontend Developer · Acme Labs")).toBeVisible();

  // Results.
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Frontend Developer · Acme Labs");
  await expect(
    page.getByText(`Remote · EU · Profile: ${name}`, { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "ATS score" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Gap analysis" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Tailored CV" }),
  ).toBeVisible();
  await expect(page.getByText("Jane Example", { exact: true })).toBeVisible();

  // Correct the job title before saving.
  await page.getByRole("button", { name: "Edit job details" }).click();
  const editor = page.getByRole("form", { name: "Job details" });
  await editor.getByLabel("Job title").fill("Frontend Engineer");
  await editor.getByRole("button", { name: "Done" }).click();
  await expect(heading).toHaveText("Frontend Engineer · Acme Labs");

  const cvId = await saveResults(page, created);
  await expect(heading).toHaveText("Frontend Engineer · Acme Labs");
  await expect(
    page.getByText(`Remote · EU · Profile: ${name} · Created `, {
      exact: false,
    }),
  ).toBeVisible();

  // My CVs lists it.
  await page.goto("/cvs");
  const card = cvLink(page, cvId);
  await expect(card).toContainText("Frontend Engineer");
  await expect(card).toContainText(/\d+ ATS · (Strong|Good|Needs work)/);
  await expect(card).toContainText("Acme Labs · Remote · EU");
  await expect(card).toContainText(`${name} profile`);

  // Detail: the saved PDF.
  await card.click();
  await expect(page).toHaveURL(`/cvs/${cvId}`);
  const pdf = await downloadPdf(page, new RegExp(`^/api/cvs/${cvId}/pdf$`));
  expect(pdf.response.status()).toBe(200);
  expect(pdf.response.headers()["content-type"]).toContain("application/pdf");
  expect(pdf.body.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(pdf.saved.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(pdf.saved.equals(pdf.body)).toBe(true);
  expect(pdf.fileName).toBe("Jane Example - Frontend Engineer - CV.pdf");

  // Delete it: gone from My CVs; the profile stays.
  await page.getByRole("button", { name: "Delete CV" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete “Frontend Engineer · Acme Labs”?");
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/cvs$/);
  await expect(card).toHaveCount(0);
  expect((await page.goto(`/cvs/${cvId}`))?.status()).toBe(404);

  await deleteProfile(page, profileId);
});

test("tailors a CV outside tech and downloads it before saving", async ({
  page,
  created,
}) => {
  const name = uniqueName("Nursing");
  const profileId = await createProfile(page, created, {
    name,
    file: "nurse-example-cv.pdf",
  });
  await page.goto("/cvs");
  const savedCvs = page.locator('a[href^="/cvs/"]:not([href="/cvs/new"])');
  const before = await savedCvs.count();

  await startCv(page, name, jobDescription("nurse-en"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Registered Nurse, Medical-Surgical · Riverside Example Medical Center",
  );
  await expect(page.getByText("Maria Example", { exact: true })).toBeVisible();

  // The unsaved result's PDF comes from the POST route.
  const pdf = await downloadPdf(page, /^\/api\/cvs\/pdf$/);
  expect(pdf.response.status()).toBe(200);
  expect(pdf.response.headers()["content-type"]).toContain("application/pdf");
  expect(pdf.saved.subarray(0, 5).toString("latin1")).toBe("%PDF-");

  // Nothing was saved.
  await page.goto("/cvs");
  await expect(savedCvs).toHaveCount(before);
  await deleteProfile(page, profileId);
});
