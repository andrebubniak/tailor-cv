import "server-only";

import { fileURLToPath } from "node:url";

import {
  Document,
  Font,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import type { CvDocument } from "@/core/cv-document";

// The PDF template of the CV view-model (see README: Architecture): A4, one
// column, no tables, images or icons, Inter embedded. It renders what the
// preview renders, minus the "rewritten for this job" highlight, which is
// for the owner's review only and never reaches the PDF.

// The font files sit next to this module. Each `new URL` takes a literal
// path, so Next's bundler copies that exact file into the server build and
// rewrites the URL to the copy (a template string would match the whole
// folder and resolve every weight to one file).
Font.register({
  family: "Inter",
  fonts: [
    {
      src: fileURLToPath(new URL("./fonts/Inter-Regular.ttf", import.meta.url)),
      fontWeight: 400,
    },
    {
      src: fileURLToPath(new URL("./fonts/Inter-Medium.ttf", import.meta.url)),
      fontWeight: 500,
    },
    {
      src: fileURLToPath(
        new URL("./fonts/Inter-SemiBold.ttf", import.meta.url),
      ),
      fontWeight: 600,
    },
    {
      src: fileURLToPath(new URL("./fonts/Inter-Bold.ttf", import.meta.url)),
      fontWeight: 700,
    },
  ],
});
// Words are never split with a hyphen: a CV reads (and is parsed) better
// with whole words, and a split keyword would not be found by an ATS.
Font.registerHyphenationCallback((word) => [word]);

const INK = "#1a1a1a";
const MUTED = "#4a4a4a";
const RULE = "#c8c8c8";

const styles = StyleSheet.create({
  page: {
    paddingVertical: 48,
    paddingHorizontal: 52,
    fontFamily: "Inter",
    fontSize: 10,
    lineHeight: 1.45,
    color: INK,
  },
  name: { fontSize: 22, fontWeight: 700, lineHeight: 1.2 },
  headline: { marginTop: 4, fontSize: 12, fontWeight: 500 },
  contact: { marginTop: 4, fontSize: 9.5, color: MUTED },
  section: { marginTop: 16 },
  heading: {
    fontSize: 11.5,
    fontWeight: 600,
    paddingBottom: 3,
    marginBottom: 6,
    borderBottomWidth: 0.75,
    borderBottomColor: RULE,
  },
  entry: { marginBottom: 8 },
  entryTitle: { fontWeight: 600 },
  entryMeta: { fontWeight: 400, color: MUTED },
  bullet: { flexDirection: "row", marginTop: 2 },
  bulletMark: { width: 12 },
  bulletText: { flex: 1 },
  line: { marginBottom: 2 },
});

type Section = CvDocument["sections"][number];

/** "Title · meta", with no separator when either is missing. */
function TitleLine({ title, meta }: { title: string; meta: string }) {
  return (
    <Text style={styles.entryTitle}>
      {title}
      {meta !== "" && (
        <Text style={styles.entryMeta}>
          {title !== "" ? ` · ${meta}` : meta}
        </Text>
      )}
    </Text>
  );
}

function SectionBody({ section }: { section: Section }) {
  switch (section.kind) {
    case "summary":
      return <Text>{section.line.text}</Text>;
    case "experience":
      return section.entries.map((entry, i) => (
        <View key={i} style={styles.entry}>
          <TitleLine title={entry.title} meta={entry.dates} />
          {entry.bullets.map((bullet) => (
            <View key={bullet.path} style={styles.bullet}>
              <Text style={styles.bulletMark}>•</Text>
              <Text style={styles.bulletText}>{bullet.text}</Text>
            </View>
          ))}
        </View>
      ));
    case "projects":
      return section.entries.map((entry) => (
        <View key={entry.description.path} style={styles.entry}>
          <Text style={styles.entryTitle}>{entry.title}</Text>
          <Text>{entry.description.text}</Text>
        </View>
      ));
    case "skills":
      return <Text>{section.text}</Text>;
    case "education":
      return section.entries.map((entry, i) => (
        <Text key={i} style={styles.line}>
          {entry}
        </Text>
      ));
  }
}

export function CvPdf({ doc }: { doc: CvDocument }) {
  const contact = doc.contact.join(" · ");
  return (
    <Document
      title={doc.name}
      author={doc.name}
      language={doc.language}
      creator="TailorCV"
      producer="TailorCV"
    >
      <Page size="A4" style={styles.page}>
        <Text style={styles.name}>{doc.name}</Text>
        {doc.headline.text !== "" && (
          <Text style={styles.headline}>{doc.headline.text}</Text>
        )}
        {contact !== "" && <Text style={styles.contact}>{contact}</Text>}
        {doc.sections.map((section) => (
          <View key={section.kind} style={styles.section}>
            {/* Keeps a heading from ending a page alone. */}
            <Text style={styles.heading} minPresenceAhead={36}>
              {doc.labels[section.kind]}
            </Text>
            <SectionBody section={section} />
          </View>
        ))}
      </Page>
    </Document>
  );
}
