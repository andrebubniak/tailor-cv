import type { Locale } from "@/i18n/locale";

import type messages from "../messages/en.json";

// Makes unknown message keys and locales type errors.
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
