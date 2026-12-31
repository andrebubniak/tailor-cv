import { useFormatter, useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";

import { IconAlert, IconCheck, IconMinus } from "@/components/icons";
import { Card } from "@/components/ui/card";
import type { AtsResult } from "@/core/schemas/snapshot";
import { cn } from "@/lib/cn";

const LABEL_KEYS = {
  strong: "strong",
  good: "good",
  needs_work: "needsWork",
} as const satisfies Record<AtsResult["label"], string>;

const LABEL_STYLES = {
  strong: { Icon: IconCheck, className: "bg-success-subtle text-success" },
  good: { Icon: IconMinus, className: "bg-warning-subtle text-warning" },
  needs_work: { Icon: IconAlert, className: "bg-danger-subtle text-danger" },
} as const satisfies Record<AtsResult["label"], unknown>;

function Row({
  ok,
  label,
  children,
}: {
  ok: boolean;
  label: string;
  children: ReactNode;
}) {
  const Icon = ok ? IconCheck : IconAlert;
  return (
    <li className="flex gap-3">
      <Icon
        className={cn(
          "mt-0.5 size-5 shrink-0",
          ok ? "text-success" : "text-warning",
        )}
      />
      <span className="text-body-s text-ink-muted min-w-0 break-words">
        <span className="text-ink font-semibold">{label}</span>
        <span aria-hidden="true"> · </span>
        <span className="sr-only">: </span>
        {children}
      </span>
    </li>
  );
}

/** The ATS score, its label and how each part scored (see README). */
export function AtsCard({ ats }: { ats: AtsResult }) {
  const t = useTranslations("ats");
  const tr = useTranslations("results.ats");
  const format = useFormatter();
  const headingId = useId();
  const { Icon, className } = LABEL_STYLES[ats.label];
  const { keywords, sections } = ats;
  const failedRule = ats.format.failed[0];

  return (
    <Card
      as="section"
      aria-labelledby={headingId}
      className="flex flex-col gap-4"
    >
      <h2 id={headingId} className="text-title-m text-ink">
        {tr("title")}
      </h2>
      <p className="flex flex-wrap items-center gap-3">
        <span
          className={cn(
            "inline-flex size-10 items-center justify-center rounded-full",
            className,
          )}
        >
          <Icon className="size-6" />
        </span>
        <span className="text-title-l text-ink">
          {t("score", {
            score: ats.total,
            label: t(`scoreLabels.${LABEL_KEYS[ats.label]}`),
          })}
        </span>
      </p>
      <ul className="flex flex-col gap-3">
        <Row ok={keywords.score === 100} label={tr("keywords")}>
          {keywords.total === 0
            ? t("breakdown.noKeywords")
            : t("breakdown.keywords", {
                matched: keywords.matched,
                total: keywords.total,
              })}
        </Row>
        <Row ok={sections.missing.length === 0} label={tr("sections")}>
          {sections.missing.length === 0
            ? t("breakdown.sectionsAll")
            : t("breakdown.sectionsMissing", {
                sections: format.list(
                  sections.missing.map((name) =>
                    t(`breakdown.sectionNames.${name}`),
                  ),
                  { type: "conjunction" },
                ),
              })}
        </Row>
        <Row ok={failedRule === undefined} label={tr("format")}>
          {failedRule === undefined
            ? t("breakdown.formatOk")
            : t(`breakdown.formatRules.${failedRule}`)}
        </Row>
        <Row ok={keywords.missing.length === 0} label={tr("missing")}>
          {keywords.missing.length === 0
            ? t("breakdown.noMissingKeywords")
            : t("breakdown.missingKeywords", {
                terms: keywords.missing.join(", "),
              })}
        </Row>
      </ul>
    </Card>
  );
}
