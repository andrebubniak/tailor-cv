"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/cn";

import { isActive, NAV_ITEMS } from "./nav-items";

/** The section links below `md`, fixed to the bottom of the screen. */
export function BottomTabs() {
  const t = useTranslations("nav");
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("label")}
      className="border-divider bg-surface fixed inset-x-0 bottom-0 flex border-t px-1 py-2 md:hidden"
    >
      {NAV_ITEMS.map(({ key, href, Icon }) => {
        const active = isActive(pathname, href);

        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "text-caption flex flex-1 flex-col items-center gap-1",
              active ? "text-primary font-bold" : "text-ink-muted",
            )}
          >
            <span
              className={cn(
                "flex h-8 w-14 items-center justify-center rounded-full",
                active && "bg-primary-subtle",
              )}
            >
              <Icon className="size-5" />
            </span>
            {t(key)}
          </Link>
        );
      })}
    </nav>
  );
}
