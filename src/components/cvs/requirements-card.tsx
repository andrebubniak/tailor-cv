import { useTranslations } from "next-intl";
import { useId } from "react";

import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import type { RequirementsSummary } from "@/core/schemas/snapshot";

const STATUSES = ["met", "partial", "missing"] as const;

/** How many of the job's requirements the profile meets, by status. */
export function RequirementsCard({
  summary,
}: {
  summary: RequirementsSummary;
}) {
  const t = useTranslations("results.requirements");
  const headingId = useId();
  const total = summary.met + summary.partial + summary.missing;

  return (
    <Card
      as="section"
      aria-labelledby={headingId}
      className="flex flex-col gap-4"
    >
      <h2 id={headingId} className="text-title-m text-ink">
        {t("title")}
      </h2>
      <p className="text-body text-ink-muted">{t("found", { count: total })}</p>
      <ul className="flex flex-col gap-3">
        {STATUSES.map((status) => (
          <li key={status} className="flex items-center justify-between gap-3">
            <StatusBadge status={status} />
            <span className="text-title-m text-ink">{summary[status]}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
