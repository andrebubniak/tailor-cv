"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";

import { setLocale } from "@/app/actions/locale";
import { LOCALES, type Locale } from "@/i18n/locale";

export function LanguageSelect() {
  const t = useTranslations("common");
  const router = useRouter();
  const [selected, setSelected] = useOptimistic(useLocale());
  const [, startTransition] = useTransition();

  function change(locale: Locale) {
    startTransition(async () => {
      setSelected(locale);
      await setLocale(locale);
      router.refresh();
    });
  }

  return (
    <label>
      <span className="sr-only">{t("language")}</span>
      <select
        value={selected}
        onChange={(event) => change(event.target.value as Locale)}
        className="border-border bg-surface text-ink text-body-s min-h-10 rounded-lg border px-2"
      >
        {LOCALES.map((locale) => (
          <option key={locale} value={locale}>
            {t(`languageNames.${locale}`)}
          </option>
        ))}
      </select>
    </label>
  );
}
