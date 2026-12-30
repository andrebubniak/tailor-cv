import { useTranslations } from "next-intl";

import { IconCheck, IconSpinner } from "@/components/icons";
import { cn } from "@/lib/cn";

export type ProgressItem = {
  label: string;
  detail?: string;
  state: "done" | "active" | "pending";
};

function StateIcon({ state }: { state: ProgressItem["state"] }) {
  switch (state) {
    case "done":
      return <IconCheck className="text-success size-5 shrink-0" />;
    case "active":
      // Static under prefers-reduced-motion.
      return (
        <IconSpinner className="text-primary size-5 shrink-0 motion-safe:animate-spin" />
      );
    case "pending":
      return (
        <span
          aria-hidden="true"
          className="border-border m-0.5 size-4 shrink-0 rounded-full border-2"
        />
      );
  }
}

/** Streamed progress: a bar plus one row per step, read out as it changes. */
export function ProgressList({
  items,
  percent,
}: {
  items: ProgressItem[];
  percent: number;
}) {
  const t = useTranslations("progress");
  const value = Math.min(100, Math.max(0, Math.round(percent)));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <div
          role="progressbar"
          aria-label={t("label")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={value}
          className="bg-divider h-2 flex-1 overflow-hidden rounded-full"
        >
          <div
            className="bg-primary h-full rounded-full"
            style={{ width: `${value}%` }}
          />
        </div>
        <span aria-hidden="true" className="text-label text-ink">
          {value}%
        </span>
      </div>
      <div aria-live="polite">
        <ul className="flex flex-col gap-3">
          {items.map(({ label, detail, state }) => (
            <li key={label} className="flex gap-3">
              <StateIcon state={state} />
              <span className="sr-only">{t(`states.${state}`)}</span>
              <span className="flex flex-col">
                <span
                  className={cn(
                    "text-body",
                    state === "pending" ? "text-ink-muted" : "text-ink",
                    state === "active" && "font-semibold",
                  )}
                >
                  {label}
                </span>
                {detail && (
                  <span className="text-body-s text-ink-muted">{detail}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
