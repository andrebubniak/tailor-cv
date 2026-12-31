import {
  createProfile,
  deleteProfile,
  expect,
  profileLink,
  saveReviewedProfile,
  test,
  uniqueName,
  uploadCv,
} from "./helpers";

test("creates a profile from a PDF, edits it and deletes it", async ({
  page,
  created,
}) => {
  const name = uniqueName("Frontend");
  await uploadCv(page, name, "jane-example-cv.pdf");

  // Analyze: the steps tick as Claude's answer streams in.
  await expect(
    page.getByRole("progressbar", { name: "Progress" }),
  ).toBeVisible();
  // waitFor watches the page itself, so a step that is soon replaced by the
  // review form is not missed between two polls.
  await page.getByText("Name, email, phone and 1 link").waitFor();
  await page.getByText("2 roles found").waitFor();
  await page.getByText("8 skills found").waitFor();

  // Review: filled from the CV, nothing saved yet.
  await expect(
    page.getByText(
      "We filled this from jane-example-cv.pdf. Check every field before saving.",
    ),
  ).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue("Jane Example");
  await expect(page.getByLabel("Email")).toHaveValue("jane@example.com");
  await expect(page.getByLabel("Tagline")).toHaveValue("React + TypeScript");
  await expect(
    page.getByRole("button", { name: "Remove React", exact: true }),
  ).toBeVisible();

  const id = await saveReviewedProfile(page, name, created);
  const card = profileLink(page, id);
  await expect(card).toContainText(name);
  await expect(card).toContainText("React + TypeScript");
  await expect(card).toContainText("8 skills");

  // Edit: the saved data opens in the review form.
  await card.click();
  await expect(page).toHaveURL(`/profiles/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Edit profile",
  );
  const tagline = page.getByLabel("Tagline");
  await expect(tagline).toHaveValue("React + TypeScript");
  await tagline.fill("Accessible React apps");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page).toHaveURL(/\/profiles$/);
  await expect(card).toContainText("Accessible React apps");
  await expect(card).not.toContainText("React + TypeScript");

  // Delete: the dialog names the profile; the card is gone afterwards.
  await card.click();
  await page.getByRole("button", { name: "Delete profile" }).click();
  const dialog = page.getByRole("dialog", { name: `Delete “${name}”?` });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/profiles$/);
  await expect(card).toHaveCount(0);
  expect((await page.goto(`/profiles/${id}`))?.status()).toBe(404);
});

test("works the same for a CV from another field", async ({
  page,
  created,
}) => {
  const id = await createProfile(page, created, {
    name: uniqueName("Nursing"),
    file: "nurse-example-cv.pdf",
  });
  const card = profileLink(page, id);
  await expect(card).toContainText("Registered Nurse");

  await page.goto(`/profiles/${id}`);
  await expect(page.getByLabel("Full name")).toHaveValue("Maria Example");
  await deleteProfile(page, id);
  await expect(card).toHaveCount(0);
});
