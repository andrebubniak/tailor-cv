import { readFile } from "node:fs/promises";

import { cvFile, expect, test } from "./helpers";

const WRONG_TYPE = "This file isn't a PDF or DOCX. Choose a PDF or DOCX file.";
const TOO_LARGE = "This file is larger than 5 MB. Choose a smaller file.";

/** A 6 MB file that starts like a PDF, so only its size is wrong. */
const sixMegabytePdf = () => {
  const buffer = Buffer.alloc(6 * 1024 * 1024, " ");
  buffer.write("%PDF-1.7\n");
  return { name: "large-cv.pdf", mimeType: "application/pdf", buffer };
};

test.beforeEach(async ({ page }) => {
  await page.goto("/profiles/new");
  await page.getByLabel("Profile name").fill("Checks");
});

test("refuses a text file named .pdf", async ({ page }) => {
  const input = page.getByLabel("Choose file");
  await input.setInputFiles(cvFile("text-renamed.pdf"));
  await expect(
    page.getByRole("alert").filter({ hasText: WRONG_TYPE }),
  ).toBeVisible();
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("ready to analyze")).toHaveCount(0);

  // Analyze does not start; the file field gets focus.
  await page.getByRole("button", { name: "Analyze CV" }).click();
  await expect(input).toBeFocused();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});

test("refuses a file over 5 MB", async ({ page }) => {
  await page.getByLabel("Choose file").setInputFiles(sixMegabytePdf());
  await expect(
    page.getByRole("alert").filter({ hasText: TOO_LARGE }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Analyze CV" }).click();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});

test("shows the server's answer for a zip named .docx", async ({ page }) => {
  // Its signature passes the browser's check; only the server can tell.
  await page
    .getByLabel("Choose file")
    .setInputFiles(cvFile("zip-renamed.docx"));
  await page.getByRole("button", { name: "Analyze CV" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: WRONG_TYPE }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to upload" }).click();
  await expect(page.getByLabel("Profile name")).toHaveValue("Checks");
});

test("the server refuses the same files on its own", async ({ request }) => {
  const analyze = async (file: {
    name: string;
    mimeType: string;
    buffer: Buffer;
  }) => {
    const response = await request.post("/api/profiles/analyze", {
      multipart: { file },
    });
    const lines = (await response.text()).trim().split("\n");
    return JSON.parse(lines.at(-1) ?? "null") as unknown;
  };

  expect(
    await analyze({
      name: "text-renamed.pdf",
      mimeType: "application/pdf",
      buffer: await readFile(cvFile("text-renamed.pdf")),
    }),
  ).toEqual({ type: "error", code: "invalid_file_type" });
  expect(await analyze(sixMegabytePdf())).toEqual({
    type: "error",
    code: "file_too_large",
  });
});
