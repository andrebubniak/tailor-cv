import { describe, expect, it } from "vitest";

import backendPtJson from "../../../tests/fixtures/generations/backend-pt.json";
import frontendEnJson from "../../../tests/fixtures/generations/frontend-en.json";
import nurseEnJson from "../../../tests/fixtures/generations/nurse-en.json";
import janeJson from "../../../tests/fixtures/jane-example.profile.json";
import nurseJson from "../../../tests/fixtures/nurse.profile.json";
import sparseJson from "../../../tests/fixtures/sparse.profile.json";
import {
  pdfPageContents,
  pdfText,
  pdfTextRuns,
} from "../../../tests/helpers/pdf-text";

import {
  buildCvDocument,
  cvPlainText,
  type CvDocument,
  type CvLine,
} from "@/core/cv-document";
import { detectRewritten } from "@/core/rewritten";
import { GenerationSchema, type Generation } from "@/core/schemas/ai";
import {
  ProfileContentSchema,
  type ProfileContent,
} from "@/core/schemas/profile";

import { pdfFileName, renderCvPdf } from "./render";

const jane: ProfileContent = ProfileContentSchema.parse(janeJson);
const nurse: ProfileContent = ProfileContentSchema.parse(nurseJson);
const sparse: ProfileContent = ProfileContentSchema.parse(sparseJson);
const frontendEn: Generation = GenerationSchema.parse(frontendEnJson);
const backendPt: Generation = GenerationSchema.parse(backendPtJson);
const nurseEn: Generation = GenerationSchema.parse(nurseEnJson);

const docOf = (profile: ProfileContent, gen: Generation): CvDocument =>
  buildCvDocument(profile, gen, detectRewritten(profile, gen));

/** Every view-model line, as the preview and the ATS score read them. */
const plainLines = (doc: CvDocument) => cvPlainText(doc).split("\n");

/** The document with every line's `rewritten` flag set to `value`. */
function flagAll(doc: CvDocument, value: boolean): CvDocument {
  const flag = (line: CvLine): CvLine => ({ ...line, rewritten: value });
  return {
    ...doc,
    headline: flag(doc.headline),
    sections: doc.sections.map((section) => {
      switch (section.kind) {
        case "summary":
          return { ...section, line: flag(section.line) };
        case "experience":
          return {
            ...section,
            entries: section.entries.map((entry) => ({
              ...entry,
              bullets: entry.bullets.map(flag),
            })),
          };
        case "projects":
          return {
            ...section,
            entries: section.entries.map((entry) => ({
              ...entry,
              description: flag(entry.description),
            })),
          };
        default:
          return section;
      }
    }),
  };
}

describe("renderCvPdf", () => {
  const cases = [
    ["Jane, frontend job in English", jane, frontendEn],
    ["Jane, backend job in Portuguese", jane, backendPt],
    ["a nurse, nursing job in English", nurse, nurseEn],
    ["a sparse profile", sparse, frontendEn],
  ] as const;

  it.each(cases)("writes a PDF file (%s)", async (_, profile, gen) => {
    const bytes = await renderCvPdf(docOf(profile, gen));
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  });

  it.each(cases)(
    "has every plain-text line as selectable text, in order (%s)",
    async (_, profile, gen) => {
      const doc = docOf(profile, gen);
      const text = pdfText(await renderCvPdf(doc));
      expect(text).not.toContain("\uFFFD");
      let from = 0;
      for (const line of plainLines(doc)) {
        const at = text.indexOf(line, from);
        expect(at, `line not found after ${from}: ${line}`).toBeGreaterThan(-1);
        from = at + line.length;
      }
    },
  );

  it("writes the nurse's facts, not only the template words", async () => {
    const doc = docOf(nurse, nurseEn);
    const text = pdfText(await renderCvPdf(doc));
    expect(text).toContain("Maria Example");
    expect(text).toContain("maria@example.com");
    expect(text).toContain(doc.labels.experience);
  });

  it("uses the job language's headings and date words", async () => {
    const doc = docOf(jane, backendPt);
    const text = pdfText(await renderCvPdf(doc));
    for (const heading of ["Resumo", "Experiência", "Competências"]) {
      expect(text).toContain(heading);
    }
    expect(text).toContain("Atual");
    expect(text).not.toMatch(/\b(Summary|Experience|Present)\b/);
  });

  it("embeds Inter in every weight it uses, and no other font", async () => {
    const source = Buffer.from(
      await renderCvPdf(docOf(jane, frontendEn)),
    ).toString("latin1");
    const fonts = new Set(
      [...source.matchAll(/\/BaseFont \/[A-Z]{6}\+(\S+)/g)].map(([, f]) => f),
    );
    expect([...fonts].sort()).toEqual([
      "Inter-Bold",
      "Inter-Medium",
      "Inter-Regular",
      "Inter-SemiBold",
    ]);
    expect(source).toContain("/FontFile2");
    expect(source).not.toMatch(/\/BaseFont \/(Helvetica|Times|Courier)/);
  });

  it("uses A4 pages", async () => {
    const source = Buffer.from(
      await renderCvPdf(docOf(jane, frontendEn)),
    ).toString("latin1");
    const boxes = [...source.matchAll(/\/MediaBox \[([^\]]*)\]/g)].map(
      ([, box = ""]) => box.split(" ").map(Number),
    );
    expect(boxes.length).toBeGreaterThan(0);
    for (const [x, y, width, height] of boxes) {
      expect([x, y]).toEqual([0, 0]);
      expect(width).toBeCloseTo(595.28, 1);
      expect(height).toBeCloseTo(841.89, 1);
    }
  });

  it("draws rewritten lines exactly like the others", async () => {
    const doc = docOf(jane, frontendEn);
    // The fixture has rewritten lines, so the comparison means something.
    expect(JSON.stringify(doc)).toContain('"rewritten":true');
    expect(JSON.stringify(doc)).toContain('"rewritten":false');
    const [none, all, real] = await Promise.all([
      renderCvPdf(flagAll(doc, false)),
      renderCvPdf(flagAll(doc, true)),
      renderCvPdf(doc),
    ]);
    // Pages with drawing on them, so equal contents cannot be two empty lists.
    const pages = pdfPageContents(none);
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) expect(page).not.toBe("");
    expect(pdfPageContents(all)).toEqual(pages);
    expect(pdfPageContents(real)).toEqual(pages);
  });

  it("does not hyphenate words at line ends", async () => {
    const doc = docOf(jane, frontendEn);
    // Words wider than the line force breaks inside them (a long URL or
    // identifier can do this); the default layout would add hyphens there.
    const word = "pneumonoultramicroscopicsilicovolcanoconiosis".repeat(3);
    const summary = [word, word, word].join(" ");
    const long: CvDocument = {
      ...doc,
      sections: [
        {
          kind: "summary",
          line: { path: "summary", text: summary, rewritten: false },
        },
      ],
    };
    const runs = pdfTextRuns(await renderCvPdf(long));
    expect(runs.join("")).toContain(summary);
    // A run ending in a letter + "-" is a word split by the layout.
    expect(runs.filter((run) => /\p{L}-$/u.test(run))).toEqual([]);
  });
});

describe("pdfFileName", () => {
  it("names the file after the person and the job", () => {
    expect(pdfFileName("Jane Example", "Frontend Developer")).toBe(
      "Jane Example - Frontend Developer - CV.pdf",
    );
  });

  it("removes characters that file systems reject", () => {
    expect(pdfFileName('Jane "JJ" Example', "Dev/Ops: C*? <Lead>|\\")).toBe(
      "Jane JJ Example - DevOps C Lead - CV.pdf",
    );
  });

  it("keeps accents and other letters", () => {
    expect(pdfFileName("João Exemplo", "Engenheiro de Software Sênior")).toBe(
      "João Exemplo - Engenheiro de Software Sênior - CV.pdf",
    );
  });

  it("collapses whitespace, including line breaks and tabs", () => {
    expect(pdfFileName("  Jane \t Example ", "Nurse\n(Nights)")).toBe(
      "Jane Example - Nurse (Nights) - CV.pdf",
    );
  });

  it("leaves out a part that is empty after cleaning", () => {
    expect(pdfFileName("", "Registered Nurse")).toBe(
      "Registered Nurse - CV.pdf",
    );
    expect(pdfFileName("Jane Example", '<>:"')).toBe("Jane Example - CV.pdf");
    expect(pdfFileName(" ", " ")).toBe("CV.pdf");
  });
});
