// Text normalisation and term matching (spec §9.6), shared by the traceability
// checker, ATS scoring and rewritten detection.

// A leading "." (".NET") or "#" stays; an ellipsis does not.
const LEADING_PUNCTUATION = /^(?:\.{2,}|(?!\.[\p{L}\p{N}]|#)\p{P})+/u;
// A trailing "#" ("C#") or "%" stays. The lookbehind starts the match only at
// the beginning of a run, which keeps long runs linear.
const TRAILING_PUNCTUATION = /(?<![^\P{P}#%])[^\P{P}#%]+$/u;

// Besides spaces, these separate words when matching terms: hyphens, dashes,
// "&" and bullets among them. A comma between digits ("1,200") is part of the
// number, and "+" joins words ("React+Redux") unless it is part of "++".
const TERM_SEPARATORS =
  /[\s/|;:()[\]{}&·•\p{Pd}]+|(?<!\d),|,(?!\d)|(?<!\+)\+(?=[\p{L}\p{N}])/u;
// Removed before folding, because NFKD would turn "Oracle™" into "oracletm".
const MARKS = /[®™©`]/gu;
const POSSESSIVE = /(?<=\S)['’]s(?![\p{L}\p{N}])/gu;

const ALIASES = new Map([
  ["react.js", "react"],
  ["reactjs", "react"],
  ["nodejs", "node.js"],
  ["node", "node.js"],
  ["postgres", "postgresql"],
  ["ts", "typescript"],
  ["js", "javascript"],
  ["k8s", "kubernetes"],
]);

// A number as written ("1,200"), then an optional magnitude ("10k", "10 million",
// "2 milhões") and an optional "%", "x" or "+" ("30 %", "2×", "50+").
const NUMBER =
  /(\d+(?:[.,]\d+)*)((?:\s?(?:million|billion|bn|mil|milh(?:[ãa]o|[õo]es)|bilh(?:[ãa]o|[õo]es))|[kmb])(?![\p{L}\d]))?(\s?%|[x×](?![\p{L}\d])|\+(?![\d+]))?/giu;
const MAGNITUDES = new Map([
  ["k", "k"],
  ["mil", "k"],
  ["m", "m"],
  ["million", "m"],
  ["milhao", "m"],
  ["milhoes", "m"],
  ["b", "b"],
  ["bn", "b"],
  ["billion", "b"],
  ["bilhao", "b"],
  ["bilhoes", "b"],
]);
// A whole word of letter, digits and letter (k8s, i18n, a11y) is a name.
const NUMERONYM = /(?<![\p{L}\d])(\p{L})\d+(\p{L})(?![\p{L}\d])/gu;

function fold(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

function toWords(text: string, separators: RegExp): string[] {
  return fold(text)
    .split(separators)
    .map((word) =>
      word.replace(LEADING_PUNCTUATION, "").replace(TRAILING_PUNCTUATION, ""),
    )
    .filter((word) => word !== "");
}

/** Words in canonical spelling, wrapped in spaces so that `includes` matches whole words. */
function toTermString(text: string): string {
  const cleaned = text.replace(MARKS, " ").replace(POSSESSIVE, " ");
  const words = toWords(cleaned, TERM_SEPARATORS)
    // "#GraphQL" is a tag for GraphQL; the "#" of "C#" is at the other end.
    .map((word) => word.replace(/^#+/u, ""))
    .filter((word) => word !== "")
    .map((word) => ALIASES.get(word) ?? word);
  return words.length === 0 ? "" : ` ${words.join(" ")} `;
}

export function normalize(text: string): string {
  return toWords(text, /\s+/u).join(" ");
}

export function containsTerm(text: string, term: string): boolean {
  const needle = toTermString(term);
  return needle !== "" && toTermString(text).includes(needle);
}

export function sameTerm(a: string, b: string): boolean {
  const first = toTermString(a);
  return first !== "" && first === toTermString(b);
}

export function extractNumbers(text: string): string[] {
  // NFC, not NFKD: NFKD would turn "10²" into "102".
  const matches = text
    .normalize("NFC")
    .replace(NUMERONYM, "$1$2")
    .matchAll(NUMBER);
  return Array.from(matches, ([, digits = "", magnitude = "", suffix = ""]) => {
    const unit = MAGNITUDES.get(fold(magnitude.trim())) ?? "";
    return digits + unit + suffix.trim().replace(/[X×]/u, "x");
  });
}

/**
 * Compares numbers by value across locales: "1.5x" and "1,5x" share a key. A "," or "."
 * before exactly three digits separates thousands; any other one is a decimal mark.
 */
export function numberKey(n: string): string {
  return n.replace(/[.,](?=\d{3}(?!\d))/gu, "").replace(/,/gu, ".");
}
