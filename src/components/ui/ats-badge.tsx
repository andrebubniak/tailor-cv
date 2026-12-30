import { useTranslations } from "next-intl";

import { IconAlert, IconCheck, IconMinus } from "@/components/icons";
import { atsLabel } from "@/core/ats";
import type { AtsLabel } from "@/core/schemas/snapshot";
import { cn } from "@/lib/cn";

import { badgeClasses } from "./status-badge";

const STYLES = {
  strong: {
    key: "strong",
    Icon: IconCheck,
    className: "bg-success-subtle text-success",
  },
  good: {
    key: "good",
    Icon: IconMinus,
    className: "bg-warning-subtle text-warning",
  },
  needs_work: {
    key: "needsWork",
    Icon: IconAlert,
    className: "bg-danger-subtle text-danger",
  },
} as const satisfies Record<AtsLabel, unknown>;

/** "86 ATS · Strong", with the label from the ATS thresholds. */
export function AtsBadge({ score }: { score: number }) {
  const t = useTranslations("ats");
  const { key, Icon, className } = STYLES[atsLabel(score)];

  return (
    <span className={cn(badgeClasses, className)}>
      <Icon className="size-4 shrink-0" />
      {t("badge", { score, label: t(`labels.${key}`) })}
    </span>
  );
}
