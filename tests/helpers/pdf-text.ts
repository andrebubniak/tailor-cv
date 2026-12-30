import { inflateSync } from "node:zlib";

// Reads the text of a PDF the way a viewer does, for tests: inflate the page
// content streams, take the glyph codes shown by `Tj`/`TJ`, and map them to
// characters through each font's ToUnicode CMap. react-pdf embeds TTF fonts as
// Identity-H subsets, so the content streams hold hex glyph ids, not text;
// searching the raw bytes for words would never match.
//
// Supports what react-pdf writes (one Pages node, `/FlateDecode` or plain
// streams, `bfrange` arrays and `bfchar` entries), not PDF in general.

type PdfObject = { dict: string; stream?: Buffer };

function parseObjects(bytes: Uint8Array): Map<number, PdfObject> {
  const source = Buffer.from(bytes).toString("latin1");
  const objects = new Map<number, PdfObject>();
  const header = /(\d+) 0 obj\n/g;
  let match: RegExpExecArray | null;
  while ((match = header.exec(source)) !== null) {
    const start = header.lastIndex;
    const end = source.indexOf("\nendobj", start);
    const body = source.slice(start, end);
    const streamAt = body.indexOf("\nstream\n");
    if (streamAt === -1) {
      objects.set(Number(match[1]), { dict: body });
      continue;
    }
    const dict = body.slice(0, streamAt);
    const length = Number(/\/Length (\d+)/.exec(dict)?.[1]);
    const dataStart = start + streamAt + "\nstream\n".length;
    const raw = Buffer.from(
      source.slice(dataStart, dataStart + length),
      "latin1",
    );
    const stream = dict.includes("/FlateDecode") ? inflateSync(raw) : raw;
    objects.set(Number(match[1]), { dict, stream });
  }
  return objects;
}

const ref = (dict: string, key: string): number | undefined => {
  const found = new RegExp(`/${key} (\\d+) 0 R`).exec(dict);
  return found ? Number(found[1]) : undefined;
};

/** UTF-16BE hex → string. */
const utf16 = (hex: string) =>
  String.fromCharCode(
    ...(hex.match(/.{4}/g) ?? []).map((unit) => parseInt(unit, 16)),
  );

/** Glyph code → text, from a ToUnicode CMap. */
function parseCmap(cmap: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const [, block = ""] of cmap.matchAll(
    /beginbfrange([\s\S]*?)endbfrange/g,
  )) {
    for (const [, lo = "", hi = "", target = ""] of block.matchAll(
      /<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(\[[^\]]*\]|<[0-9a-f]+>)/gi,
    )) {
      const first = parseInt(lo, 16);
      const last = parseInt(hi, 16);
      if (target.startsWith("[")) {
        const items = [...target.matchAll(/<([0-9a-f]+)>/gi)];
        items.forEach(([, hex = ""], i) => map.set(first + i, utf16(hex)));
      } else {
        const base = parseInt(target.slice(1, -1), 16);
        for (let code = first; code <= last; code += 1) {
          map.set(code, String.fromCharCode(base + code - first));
        }
      }
    }
  }
  for (const [, block = ""] of cmap.matchAll(
    /beginbfchar([\s\S]*?)endbfchar/g,
  )) {
    for (const [, code = "", hex = ""] of block.matchAll(
      /<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi,
    )) {
      map.set(parseInt(code, 16), utf16(hex));
    }
  }
  return map;
}

/**
 * The text runs of every page, in drawing order: one string per `BT … ET`
 * block. A wrapped paragraph is several runs.
 */
export function pdfTextRuns(bytes: Uint8Array): string[] {
  const objects = parseObjects(bytes);
  const get = (id: number | undefined): PdfObject => {
    const found = id === undefined ? undefined : objects.get(id);
    if (!found) throw new Error(`PDF object ${id} not found`);
    return found;
  };

  const catalog = [...objects.values()].find(({ dict }) =>
    dict.includes("/Type /Catalog"),
  );
  if (!catalog) throw new Error("PDF catalog not found");
  const pages = get(ref(catalog.dict, "Pages"));
  const kids = /\/Kids \[([^\]]*)\]/.exec(pages.dict)?.[1] ?? "";
  const pageIds = [...kids.matchAll(/(\d+) 0 R/g)].map(([, id]) => Number(id));

  const runs: string[] = [];
  for (const pageId of pageIds) {
    const page = get(pageId);
    const resources = get(ref(page.dict, "Resources"));
    const fontDict = /\/Font <<([\s\S]*?)>>/.exec(resources.dict)?.[1] ?? "";
    const fonts = new Map<string, Map<number, string>>();
    for (const [, name = "", id] of fontDict.matchAll(/\/(\S+) (\d+) 0 R/g)) {
      const font = get(Number(id));
      const cmap = get(ref(font.dict, "ToUnicode")).stream;
      fonts.set(name, parseCmap(cmap?.toString("latin1") ?? ""));
    }

    const content = get(ref(page.dict, "Contents")).stream?.toString("latin1");
    for (const [, block = ""] of (content ?? "").matchAll(
      /\bBT\b([\s\S]*?)\bET\b/g,
    )) {
      let cmap: Map<number, string> | undefined;
      let text = "";
      for (const [, font, shown] of block.matchAll(
        /\/(\S+) [\d.]+ Tf|(\[[^\]]*\]\s*TJ|<[0-9a-f]*>\s*Tj)/gi,
      )) {
        if (font !== undefined) {
          cmap = fonts.get(font);
          continue;
        }
        if (cmap === undefined) throw new Error("Text shown before a font");
        const map = cmap;
        for (const [, hex = ""] of (shown ?? "").matchAll(/<([0-9a-f]*)>/gi)) {
          for (const code of hex.match(/.{4}/g) ?? []) {
            text += map.get(parseInt(code, 16)) ?? "\uFFFD";
          }
        }
      }
      runs.push(text);
    }
  }
  return runs;
}

/** All the text, runs joined as drawn (wrapped lines keep their spaces). */
export function pdfText(bytes: Uint8Array): string {
  return pdfTextRuns(bytes).join("");
}

/** The inflated content stream of every page, for comparing drawings. */
export function pdfPageContents(bytes: Uint8Array): string[] {
  const objects = parseObjects(bytes);
  return [...objects.values()]
    .filter(({ dict }) => dict.includes("/Type /Page\n"))
    .map(({ dict }) => {
      const id = ref(dict, "Contents");
      return (
        (id === undefined ? undefined : objects.get(id))?.stream?.toString(
          "latin1",
        ) ?? ""
      );
    });
}
