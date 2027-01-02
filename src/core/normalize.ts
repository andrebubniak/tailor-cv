// Text normalisation and term matching, shared by the traceability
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

// Numbers written as words, by language, folded (no accents, lower case):
// 2 to 20 in order ("|" separates spellings of the same number), then a dozen
// and a hundred. "One" and its forms are left out: they are too common as
// plain words.
const wordNumbers = (counts: string, more: Record<string, number>) =>
  new Map([
    ...counts
      .split(" ")
      .flatMap((spellings, index) =>
        spellings.split("|").map((word) => [word, index + 2] as const),
      ),
    ...Object.entries(more),
  ]);
const WORD_NUMBERS = {
  en: wordNumbers(
    "two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty",
    { dozen: 12, dozens: 12, hundred: 100, hundreds: 100 },
  ),
  pt: wordNumbers(
    "dois|duas tres quatro cinco seis sete oito nove dez onze doze treze catorze|quatorze quinze dezesseis|dezasseis dezessete|dezassete dezoito dezenove|dezanove vinte",
    { duzia: 12, duzias: 12, cem: 100, centena: 100, centenas: 100 },
  ),
  es: wordNumbers(
    "dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte",
    { docena: 12, docenas: 12, cien: 100, cientos: 100 },
  ),
};
type WordLanguage = keyof typeof WORD_NUMBERS;

const ALL_WORD_NUMBERS: ReadonlyMap<string, number> = new Map(
  Object.values(WORD_NUMBERS).flatMap((words) => [...words]),
);
// Plain words in another of the languages: Portuguese "dos" (of the), English
// "once", Portuguese "doce" (sweet). They count only in their own language.
const AMBIGUOUS_WORDS = new Set(["dos", "once", "doce"]);

const isWordLanguage = (tag: string): tag is WordLanguage =>
  Object.hasOwn(WORD_NUMBERS, tag);

/**
 * Which number words to read. A language tag ("en", "pt-BR") gives that
 * language's words, and none for a language without a list; "any" gives the
 * words of every language but the ambiguous ones, for text whose language is
 * unknown; "all" gives every word, ambiguous ones included; "none" reads
 * digits only.
 */
export type NumberWords = "all" | "any" | "none" | (string & {});

function numberWords(language: NumberWords): ReadonlySet<string> {
  if (language === "none") return new Set();
  if (language === "all") return new Set(ALL_WORD_NUMBERS.keys());
  if (language === "any") {
    return new Set(
      [...ALL_WORD_NUMBERS.keys()].filter((w) => !AMBIGUOUS_WORDS.has(w)),
    );
  }
  const base = language.toLowerCase().split(/[-_]/u)[0] ?? "";
  return isWordLanguage(base) ? new Set(WORD_NUMBERS[base].keys()) : new Set();
}

// A word, or two joined by a hyphen or dash ("two-person", "twenty-five").
const WORD = /(?<![\p{L}\p{N}])(\p{L}+)(?:\p{Pd}(\p{L}+))?(?![\p{L}\p{N}])/gu;
// In a hyphenated compound, a number word is a count only before a unit of
// time ("two-year contract") or another number ("two–three shifts"); before
// any other word it is part of an adjective or a name ("two-factor",
// "three-tier", "Two-Step").
const TIME_UNITS = new Set(
  "year years month months week weeks day days hour hours minute minutes".split(
    " ",
  ),
);
// English tens and ones that make one number: "twenty-five" is 25.
const TENS = new Map([["twenty", 20]]);
const ONES = new Map(
  "one two three four five six seven eight nine"
    .split(" ")
    .map((word, index) => [word, index + 1] as const),
);
const compoundValue = (first: string, second: string) => {
  const tens = TENS.get(fold(first));
  const ones = ONES.get(fold(second));
  return tens === undefined || ones === undefined ? undefined : tens + ones;
};

/**
 * The numbers in a text as written, in order: digits ("30%", "1,200", "10k")
 * and, for the languages `words` selects, numbers written as words ("twelve").
 */
export function extractNumbers(
  text: string,
  words: NumberWords = "any",
): string[] {
  // NFC, not NFKD: NFKD would turn "10²" into "102".
  const normalized = text.normalize("NFC").replace(NUMERONYM, "$1$2");
  const found = Array.from(normalized.matchAll(NUMBER), (match) => {
    const [, digits = "", word = "", gap = "", letter = "", suffix = ""] =
      match;
    // A detached "m" or "b" is a unit ("10 m" is metres); "k" is always thousands.
    const detachedUnit = gap !== "" && (letter === "m" || letter === "b");
    const magnitude = detachedUnit ? "" : fold(word || letter);
    const number =
      digits +
      (MAGNITUDES.get(magnitude) ?? "") +
      suffix.trim().replace(/[X×]/u, "x");
    return { index: match.index, number };
  });
  const wanted = numberWords(words);
  if (wanted.size > 0) {
    for (const match of normalized.matchAll(WORD)) {
      const [whole, first = "", second] = match;
      const index = match.index;
      if (!wanted.has(fold(first))) continue;
      if (second === undefined) {
        found.push({ index, number: first });
      } else if (compoundValue(first, second) !== undefined) {
        found.push({ index, number: whole });
      } else if (wanted.has(fold(second))) {
        found.push({ index, number: first });
        found.push({
          index: index + whole.length - second.length,
          number: second,
        });
      } else if (TIME_UNITS.has(fold(second))) {
        found.push({ index, number: first });
      }
    }
  }
  return found.sort((a, b) => a.index - b.index).map(({ number }) => number);
}

/**
 * Compares numbers by value across locales: "1.5x" and "1,5x" share a key, and
 * so do "twelve" and "12". A "," or "."
 * before exactly three digits separates thousands; any other one is a decimal mark.
 */
export function numberKey(n: string): string {
  // A number written as a word shares the key of its digits: "twelve" = "12",
  // "twenty-five" = "25".
  const word = ALL_WORD_NUMBERS.get(fold(n));
  if (word !== undefined) return String(word);
  const [first = "", second = ""] = n.split(/\p{Pd}/u);
  const compound = compoundValue(first, second);
  if (compound !== undefined) return String(compound);
  return n.replace(/[.,](?=\d{3}(?!\d))/gu, "").replace(/,/gu, ".");
}
