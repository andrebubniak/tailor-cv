// Finds the words in a sentence that look like names: an organisation, a
// certification, a tool, a product or a place. The traceability checker
// requires each of them to appear in the profile.

// A word: letters, marks and digits, joined by ".", "+", "#", "&" or an
// apostrophe ("Node.js", "AT&T", "O'Brien"), with an optional trailing "+" or
// "#" ("C++", "C#"). Hyphens and dashes split words, so "non-ICU" gives "ICU".
// Only cased letters (Latin, Greek, Cyrillic…) make words: a script without
// case, such as Chinese or Japanese, has no capitals to mark a name.
const NAME_WORD =
  /[\p{Lu}\p{Ll}\p{Lt}\p{N}](?:[\p{Lu}\p{Ll}\p{Lt}\p{M}\p{N}]|[.+#&'’](?=[\p{Lu}\p{Ll}\p{Lt}\p{N}]))*[+#]*/gu;
const POSSESSIVE = /['’]s$/u;

// Titles and company abbreviations in English, Portuguese and Spanish. Their
// "." does not end a sentence, so the name after them is checked, and they
// are not names themselves.
const ABBREVIATIONS = [
  "Dr",
  "Dra",
  "Drs",
  "Mr",
  "Mrs",
  "Ms",
  "Sr",
  "Sra",
  "Srta",
  "St",
  "Sta",
  "Sto",
  "Prof",
  "Profa",
  "Jr",
  "Inc",
  "Ltd",
  "Ltda",
  "Co",
  "Corp",
];
const ABBREVIATION_WORDS = new Set(ABBREVIATIONS);

// Where a new sentence or list item starts, so that its first word is
// capitalised by grammar, not because it is a name: after ".", "!", "?" or
// "…" and a space (but not the "." of an abbreviation), or after ":", ";",
// "·", "•", "|", a line break, or a dash between spaces ("Nurse – Patient
// care").
const SENTENCE_BREAK = new RegExp(
  `(?<!(?<![\\p{L}])(?:${ABBREVIATIONS.join("|")}))[.!?…]+(?=\\s)|[:;·•|\\n\\r]|\\s[\\p{Pd}]\\s`,
  "u",
);
const HAS_WORD = /[\p{L}\p{N}]/u;

const ACRONYM = /^\p{Lu}{2,}$/u; // ICU, ACLS, AT&T
const MIXED_CASE = /\p{Ll}.*\p{Lu}/u; // iOS, PostgreSQL, McKinsey
// ISO9001, S3, EC2; not a multiplier such as "x10".
const LETTER_AND_DIGIT = /^(?![xX]\d)\p{L}.*\d/u;
const CAPITALISED = /^\p{Lu}./u; // Kubernetes, Lakemont (not "I" or "A")

/**
 * Languages that capitalise common nouns (German "Station", "Erfahrung"),
 * so a capital there does not mark a name. For them only acronyms, mixed case
 * and words with digits are names.
 */
const CAPITALISED_NOUN_LANGUAGES = new Set(["de", "lb"]);

function capitalisesNouns(language: string): boolean {
  const base = language.toLowerCase().split(/[-_]/u)[0] ?? "";
  return CAPITALISED_NOUN_LANGUAGES.has(base);
}

/**
 * The name-like words of a text in the given language (a tag such as "en" or
 * "pt-BR"), in order: acronyms of two or more capitals, mixed-case words,
 * words of letters and digits, and capitalised words that do not start a
 * sentence. A multi-word name gives each of its capitalised words ("Lakemont
 * Clinic" gives both). A word that starts with a digit is a number, not a name.
 */
export function extractNames(text: string, language: string): string[] {
  const capitals = !capitalisesNouns(language);
  const names: string[] = [];
  for (const sentence of text.split(SENTENCE_BREAK)) {
    for (const match of sentence.matchAll(NAME_WORD)) {
      const word = match[0].replace(POSSESSIVE, "");
      if (ABBREVIATION_WORDS.has(word)) continue;
      const letters = word.replace(/[^\p{L}]/gu, "");
      const starts = !HAS_WORD.test(sentence.slice(0, match.index));
      if (
        ACRONYM.test(letters) ||
        MIXED_CASE.test(word) ||
        LETTER_AND_DIGIT.test(word) ||
        (capitals && !starts && CAPITALISED.test(word))
      ) {
        names.push(word);
      }
    }
  }
  return names;
}

/**
 * Capitalised words that are not facts about the candidate and may appear in
 * any CV, folded (no accents, lower case): language names, so that a
 * translated CV can name a language skill in its own language; weekdays; and
 * the English month names, which English capitalises. The pronoun "I" is not
 * listed because one-letter words are never names.
 */
const ALLOWED_WORDS = new Set(
  [
    // Language names in English, Portuguese and Spanish.
    "english inglês inglés",
    "portuguese português portugués",
    "spanish espanhol español castellano",
    "french francês francés",
    "german alemão alemán",
    "italian italiano",
    "chinese mandarin chinês mandarim chino mandarín",
    "japanese japonês japonés",
    "arabic árabe",
    "russian russo ruso",
    // Weekdays in English, Portuguese and Spanish.
    "monday tuesday wednesday thursday friday saturday sunday",
    "segunda terça quarta quinta sexta sábado domingo",
    "lunes martes miércoles jueves viernes",
    // English months.
    "january february march april may june july august september october november december",
  ]
    .join(" ")
    .split(" ")
    .map(fold),
);

function fold(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Whether a name-like word is in the built-in list of words any CV may use. */
export function isAllowedName(word: string): boolean {
  return ALLOWED_WORDS.has(fold(word));
}
