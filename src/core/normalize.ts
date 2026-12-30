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
const POSSESSIVE = /(?<=\S)['’]s(?![\p{L}\p{N}])/giu;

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

// A number as written ("1,200"), then an optional magnitude and an optional "%",
// "x" or "+" ("30 %", "2×", "50+"). A magnitude is a word, which a space or
// hyphen may detach ("10 million", "10-mil"), or a single letter ("10k", "10 M")
// that no "&" follows ("10 M&A deals").
const NUMBER =
  /(\d+(?:[.,]\d+)*)(?:[\s\p{Pd}]?(millions?|billions?|trillions?|thousands?|milh(?:[ãa]o|[õo]es)|bilh(?:[ãa]o|[õo]es)|trilh(?:[ãa]o|[õo]es)|mil|mi|mm|mn|bn)(?![\p{L}\d])|([\s\p{Pd}]?)([kmb])(?![\p{L}\d&]))?(\s?%|[x×](?![\p{L}\d])|\+(?![\d+]))?/giu;
const MAGNITUDES = new Map([
  ["k", "k"],
  ["mil", "k"],
  ["thousand", "k"],
  ["thousands", "k"],
  ["m", "m"],
  ["mi", "m"],
  ["mm", "m"],
  ["mn", "m"],
  ["million", "m"],
  ["millions", "m"],
  ["milhao", "m"],
  ["milhoes", "m"],
  ["b", "b"],
  ["bn", "b"],
  ["billion", "b"],
  ["billions", "b"],
  ["bilhao", "b"],
  ["bilhoes", "b"],
  ["trillion", "t"],
  ["trillions", "t"],
  ["trilhao", "t"],
  ["trilhoes", "t"],
]);
// A whole word of letter, digits and letter (k8s, i18n, a11y) is a name. Not
// one starting with "x", which is a multiplier ("x10k").
const NUMERONYM = /(?<![\p{L}\d])(?!x)(\p{L})\d+(\p{L})(?![\p{L}\d])/giu;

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
  return Array.from(matches, (match) => {
    const [, digits = "", word = "", gap = "", letter = "", suffix = ""] =
      match;
    // A detached "m" or "b" is a unit ("10 m" is metres); "k" is always thousands.
    const detachedUnit = gap !== "" && (letter === "m" || letter === "b");
    const magnitude = detachedUnit ? "" : fold(word || letter);
    return (
      digits +
      (MAGNITUDES.get(magnitude) ?? "") +
      suffix.trim().replace(/[X×]/u, "x")
    );
  });
}

/**
 * Compares numbers by value across locales: "1.5x" and "1,5x" share a key. A "," or "."
 * before exactly three digits separates thousands; any other one is a decimal mark.
 */
export function numberKey(n: string): string {
  return n.replace(/[.,](?=\d{3}(?!\d))/gu, "").replace(/,/gu, ".");
}
