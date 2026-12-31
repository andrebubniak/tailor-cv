import { useTranslations } from "next-intl";
import { useId } from "react";

import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Requirement } from "@/core/schemas/ai";

/**
 * Every requirement of the job with its status and evidence note. The text
 * is in the job description's language, like the CV; the badges are in the
 * UI language.
 */
export function GapList({
  requirements,
  language,
}: {
  requirements: Requirement[];
  language: string;
}) {
  const t = useTranslations("results.gaps");
  const headingId = useId();

  return (
    <Card
      as="section"
      aria-labelledby={headingId}
      className="flex flex-col gap-4"
    >
      <h2 id={headingId} className="text-title-m text-ink">
        {t("title")}
      </h2>
      {requirements.length === 0 ? (
        <p className="text-body text-ink-muted">{t("empty")}</p>
      ) : (
        <ul className="divide-divider flex flex-col divide-y">
          {requirements.map((requirement) => (
            <li
              key={requirement.id}
              className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-4"
            >
              <span className="shrink-0 sm:order-last">
                <StatusBadge status={requirement.status} />
              </span>
              <span
                lang={language}
                className="flex min-w-0 flex-1 flex-col gap-1"
              >
                <span className="text-body text-ink break-words">
                  {requirement.text}
                </span>
                {requirement.note && (
                  <span className="text-body-s text-ink-muted break-words">
                    {requirement.note}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
