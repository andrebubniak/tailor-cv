import { expect, test } from "./helpers";

test("switches the interface to Portuguese and keeps it", async ({ page }) => {
  await page.goto("/profiles");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Profiles");

  await page.getByLabel("Language").selectOption("pt-BR");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Perfis");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.getByLabel("Idioma")).toHaveValue("pt-BR");

  // Walk the three sections through the main navigation.
  const nav = page.getByRole("navigation", { name: "Principal" }).first();
  await nav.getByRole("link", { name: "Novo CV" }).click();
  await expect(page).toHaveURL(/\/cvs\/new$/);
  await expect(page).toHaveTitle(/Novo CV/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Adapte um CV a uma vaga",
  );

  await nav.getByRole("link", { name: "Meus CVs" }).click();
  await expect(page).toHaveURL(/\/cvs$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Meus CVs");

  await nav.getByRole("link", { name: "Perfis" }).click();
  await expect(page).toHaveURL(/\/profiles$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Perfis");

  // The choice is a cookie, so a reload keeps it.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Perfis");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
});

test("follows a Portuguese browser on the first visit", async ({ browser }) => {
  const context = await browser.newContext({ locale: "pt-BR" });
  const page = await context.newPage();
  await page.goto("/cvs");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Meus CVs");
  await context.close();
});
