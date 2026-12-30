// Writes the sample CV files that upload tests use. Run: npm run fixtures
// Made-up people only. The files are committed, so tests never run this.
// Node runs this file by stripping its types: erasable syntax only, no JSX.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mock } from "node:test";
import { crc32 } from "node:zlib";

import {
  Document,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
} from "@react-pdf/renderer";
import {
  Document as WordDocument,
  HeadingLevel,
  Packer,
  Paragraph,
} from "docx";
import { createElement as h } from "react";

import type { ProfileContent } from "../../src/core/schemas/profile";

// Both libraries stamp their files with the current time. A fixed clock and time
// zone keep a re-run from changing the committed bytes.
process.env.TZ = "UTC";
const FIXED_DATE = new Date("2026-01-01T00:00:00Z");
mock.timers.enable({ apis: ["Date"], now: FIXED_DATE.getTime() });

const OUT_DIR = join(import.meta.dirname, "files");

type Entry = { title: string; bullets: string[] };
type Cv = {
  name: string;
  contact: string;
  sections: Array<{ heading: string; entries: Entry[] }>;
};

function readCv(fileName: string): Cv {
  const profile = JSON.parse(
    readFileSync(join(import.meta.dirname, fileName), "utf8"),
  ) as ProfileContent;
  const { contact } = profile;
  const sections = [
    {
      heading: "Summary",
      entries: [{ title: profile.summary.text, bullets: [] }],
    },
    {
      heading: "Experience",
      entries: profile.experience.map((job) => ({
        title: `${job.role} · ${job.company} · ${job.start} – ${job.end ?? "Present"}`,
        bullets: job.bullets.map(({ text }) => text),
      })),
    },
    {
      heading: "Projects",
      entries: profile.projects.map((project) => ({
        title: [project.name, project.technologies.join(", ")].join(" · "),
        bullets: [project.description.text],
      })),
    },
    {
      heading: "Education",
      entries: profile.education.map((study) => ({
        title: `${study.degree} · ${study.institution} · ${study.startYear} – ${study.endYear}`,
        bullets: [],
      })),
    },
    {
      heading: "Skills",
      entries: [
        {
          title: profile.skills.map(({ name }) => name).join(", "),
          bullets: [],
        },
      ],
    },
  ];
  return {
    name: contact.fullName,
    contact: [contact.email, contact.phone, ...Object.values(contact.links)]
      .filter(Boolean)
      .join(" · "),
    sections: sections.filter(({ entries }) => entries.length > 0),
  };
}

const styles = StyleSheet.create({
  page: { padding: 48, fontFamily: "Helvetica", fontSize: 10, lineHeight: 1.4 },
  // lineHeight again: the inherited one is computed from the page font size.
  name: { fontSize: 18, lineHeight: 1.4, fontFamily: "Helvetica-Bold" },
  heading: { marginTop: 12, fontSize: 12, fontFamily: "Helvetica-Bold" },
  bullet: { marginLeft: 12 },
});

function toPdf(cv: Cv): Promise<Buffer> {
  return renderToBuffer(
    h(
      Document,
      { title: `${cv.name} CV`, creationDate: FIXED_DATE },
      h(
        Page,
        { size: "A4", style: styles.page },
        h(Text, { style: styles.name }, cv.name),
        h(Text, null, cv.contact),
        ...cv.sections.flatMap(({ heading, entries }) => [
          h(Text, { key: heading, style: styles.heading }, heading),
          ...entries.flatMap(({ title, bullets }) => [
            h(Text, { key: title }, title),
            ...bullets.map((bullet) =>
              h(Text, { key: bullet, style: styles.bullet }, `• ${bullet}`),
            ),
          ]),
        ]),
      ),
    ),
  );
}

function toDocx(cv: Cv): Promise<Buffer> {
  const children = [
    new Paragraph({ text: cv.name, heading: HeadingLevel.TITLE }),
    new Paragraph(cv.contact),
    ...cv.sections.flatMap(({ heading, entries }) => [
      new Paragraph({ text: heading, heading: HeadingLevel.HEADING_1 }),
      ...entries.flatMap(({ title, bullets }) => [
        new Paragraph(title),
        ...bullets.map((text) => new Paragraph({ text, bullet: { level: 0 } })),
      ]),
    ]),
  ];
  return Packer.toBuffer(new WordDocument({ sections: [{ children }] }));
}

// A valid zip with one stored entry, so it has the DOCX signature but no
// word/document.xml.
function dummyZip(): Buffer {
  const name = Buffer.from("dummy.txt");
  const data = Buffer.from("not a Word document\n");
  // The fields that the local and central headers share, from "version needed".
  const shared = Buffer.alloc(26);
  shared.writeUInt16LE(20, 0);
  shared.writeUInt16LE(0x21, 8); // DOS date 1980-01-01
  shared.writeUInt32LE(crc32(data), 10);
  shared.writeUInt32LE(data.length, 14);
  shared.writeUInt32LE(data.length, 18);
  shared.writeUInt16LE(name.length, 22);

  const local = Buffer.concat([Buffer.from("PK\x03\x04"), shared, name, data]);
  const central = Buffer.concat([
    Buffer.from("PK\x01\x02\x14\x00"),
    shared,
    Buffer.alloc(14), // comment, disk, attributes, offset of the local header
    name,
  ]);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06");
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, end]);
}

const jane = readCv("jane-example.profile.json");
const nurse = readCv("nurse.profile.json");

mkdirSync(OUT_DIR, { recursive: true });
const files = {
  "jane-example-cv.pdf": await toPdf(jane),
  "jane-example-cv.docx": await toDocx(jane),
  "nurse-example-cv.pdf": await toPdf(nurse),
  "text-renamed.pdf": Buffer.from("This is plain text, not a PDF.\n"),
  "zip-renamed.docx": dummyZip(),
};
for (const [name, bytes] of Object.entries(files)) {
  writeFileSync(join(OUT_DIR, name), bytes);
  console.log(`wrote ${name} (${bytes.length} bytes)`);
}
