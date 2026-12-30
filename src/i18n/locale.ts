export const LOCALES = ["en", "pt-BR"] as const;

export type Locale = (typeof LOCALES)[number];

export const LOCALE_COOKIE = "NEXT_LOCALE";

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

/** The cookie wins; otherwise the browser's preferred language picks pt-BR (any Portuguese) or en. */
export function resolveLocale(
  cookie: string | undefined,
  acceptLanguage: string | null,
): Locale {
  if (isLocale(cookie)) return cookie;

  return /^pt(-|$)/i.test(preferredLanguage(acceptLanguage)) ? "pt-BR" : "en";
}

// Highest q wins; on a tie, the one listed first.
function preferredLanguage(acceptLanguage: string | null): string {
  let preferred = "";
  let best = 0;

  for (const entry of acceptLanguage?.split(",") ?? []) {
    const [tag = "", ...params] = entry.split(";").map((part) => part.trim());
    const q = params.find((param) => param.startsWith("q="));
    const quality = q ? Number(q.slice(2)) : 1;

    if (quality > best) {
      preferred = tag;
      best = quality;
    }
  }

  return preferred;
}
