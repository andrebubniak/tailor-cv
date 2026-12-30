import Link from "next/link";
import { useTranslations } from "next-intl";

import { IconPlus } from "@/components/icons";

/** The first grid item: a dashed card that starts the new-profile flow. */
export function NewProfileCard() {
  const t = useTranslations("profiles");

  return (
    <li className="min-w-0">
      <Link
        href="/profiles/new"
        className="border-border bg-surface flex h-full min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center md:p-6"
      >
        <span className="bg-primary-subtle text-primary flex size-10 items-center justify-center rounded-full">
          <IconPlus className="size-5" />
        </span>
        <span className="text-title-s text-primary">{t("newProfile")}</span>
        <span className="text-body-s text-ink-muted">
          {t("newProfileHint")}
        </span>
      </Link>
    </li>
  );
}
