import { useTranslations } from "next-intl";

import { IconCheck, IconMinus, IconX } from "@/components/icons";
import type { Requirement } from "@/core/schemas/ai";
import { cn } from "@/lib/cn";

export type RequirementStatus = Requirement["status"];

const STYLES = {
  met: { Icon: IconCheck, className: "bg-success-subtle text-success" },
  partial: { Icon: IconMinus, className: "bg-warning-subtle text-warning" },
  missing: { Icon: IconX, className: "bg-danger-subtle text-danger" },
} as const;

export const badgeClasses =
  "text-label inline-flex items-center gap-1 rounded-full px-2.5 py-1";

/** Requirement status as icon + text, never colour alone. */
export function StatusBadge({ status }: { status: RequirementStatus }) {
  const t = useTranslations("status");
  const { Icon, className } = STYLES[status];

  return (
    <span className={cn(badgeClasses, className)}>
      <Icon className="size-4 shrink-0" />
      {t(status)}
    </span>
  );
}
