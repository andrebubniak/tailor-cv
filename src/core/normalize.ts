// Text normalisation and term matching (spec §9.6), shared by the traceability
// checker, ATS scoring and rewritten detection.

// A leading "." (".NET") or "#" stays; an ellipsis does not.
const LEADING_PUNCTUATION = /^(?:\.{2,}|(?!\.[\p{L}\p{N}]|#)\p{P})+/u;
// A trailing "#" ("C#") or "%" stays. The lookbehind starts the match only at
// the beginning of a run, which keeps long runs linear.
const TRAILING_PUNCTUATION = /(?<![^\P{P}#%])[^\P{P}#%]+$/u;

// Besides spaces, these (hyphens and dashes included) separate words when
// matching terms. A comma between digits ("1,200") is part of the number.
const TERM_SEPARATORS = /[\s/|;:()[\]{}\p{Pd}]+|(?<!\d),|,(?!\d)/u;

const ALIASES = new Map([
  ["react.js", "react"],
  ["node", "node.js"],
  ["postgres", "postgresql"],
  ["ts", "typescript"],
  ["js", "javascript"],
  ["k8s", "kubernetes"],
]);

// "1,200", "30%", "30 %", "1.5x", "2×".
const NUMBER = /\d+(?:[.,]\d+)*(?:\s?%|[x×](?![\p{L}\d]))?/giu;
// The digits in k8s, i18n or a11y are part of a name, not a number.
const NUMERONYM = /(?<![\p{L}\d])(\p{L})\d+(?=\p{L})/gu;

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
  const words = toWords(text, TERM_SEPARATORS).map(
    (word) => ALIASES.get(word) ?? word,
  );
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
  const matches = text.replace(NUMERONYM, "$1").match(NUMBER) ?? [];
  return matches.map((number) =>
    number.replace(/\s/u, "").replace(/[X×]/u, "x"),
  );
}

/**
 * Compares numbers by value across locales: "1.5x" and "1,5x" share a key. A "," or "."
 * before exactly three digits separates thousands; any other one is a decimal mark.
 */
export function numberKey(n: string): string {
  return n.replace(/[.,](?=\d{3}(?!\d))/gu, "").replace(/,/gu, ".");
}
