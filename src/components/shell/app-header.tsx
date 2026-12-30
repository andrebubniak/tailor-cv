"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/cn";

import { LanguageSelect } from "./language-select";
import { Logo } from "./logo";
import { isActive, NAV_ITEMS } from "./nav-items";

/** Top bar: wordmark and language select, plus the section links from `md` up. */
export function AppHeader() {
  const t = useTranslations("nav");
  const pathname = usePathname();

  return (
    <header className="border-divider bg-surface flex min-h-16 items-center gap-10 border-b px-4 md:px-12">
      <Logo />
      <nav aria-label={t("label")} className="hidden gap-1 md:flex">
        {NAV_ITEMS.map(({ key, href }) => {
          const active = isActive(pathname, href);

          return (
            <Link
              key={key}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "text-body-s rounded-lg px-3.5 py-2.5",
                active
                  ? "bg-primary-subtle text-primary font-semibold"
                  : "text-ink-muted",
              )}
            >
              {t(key)}
            </Link>
          );
        })}
      </nav>
      <div className="ml-auto">
        <LanguageSelect />
      </div>
    </header>
  );
}
