import { useTranslations } from "next-intl";

import { cn } from "@/lib/cn";

type StepperProps = {
  steps: string[];
  /** Index of the current step, from 0. */
  current: number;
};

/**
 * From `md` up: numbered circles joined by lines. Below: one bar per step and
 * "Step N of M · Label". Each layout is hidden at the other size, so screen
 * readers meet only one.
 */
export function Stepper({ steps, current }: StepperProps) {
  const t = useTranslations("stepper");

  return (
    <div>
      <ol className="hidden items-center gap-3 md:flex">
        {steps.map((label, index) => (
          <li
            key={label}
            aria-current={index === current ? "step" : undefined}
            className="flex flex-1 items-center gap-3 last:flex-none"
          >
            <span
              className={cn(
                "text-label flex size-8 shrink-0 items-center justify-center rounded-full border",
                index === current &&
                  "border-primary bg-primary text-on-primary",
                index < current &&
                  "border-primary bg-primary-subtle text-primary",
                index > current && "border-border bg-surface text-ink-muted",
              )}
            >
              {index + 1}
            </span>
            <span
              className={cn(
                "text-body-s",
                index === current ? "text-ink font-semibold" : "text-ink-muted",
              )}
            >
              {label}
            </span>
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={cn(
                  "h-0.5 flex-1 rounded-full",
                  index < current ? "bg-primary" : "bg-divider",
                )}
              />
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2 md:hidden">
        <div aria-hidden="true" className="flex gap-1.5">
          {steps.map((label, index) => (
            <span
              key={label}
              className={cn(
                "h-1 flex-1 rounded-full",
                index <= current ? "bg-primary" : "bg-divider",
              )}
            />
          ))}
        </div>
        <p className="text-label text-ink">
          {t("position", {
            current: current + 1,
            total: steps.length,
            label: steps[current] ?? "",
          })}
        </p>
      </div>
    </div>
  );
}
