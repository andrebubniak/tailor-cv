"use client";

import { useTranslations } from "next-intl";

import { IconAlert } from "@/components/icons";
import { useErrorMessage } from "@/components/stream/error-message";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProgressList, type ProgressItem } from "@/components/ui/progress-list";
import type { ErrorCode } from "@/core/errors";
import type { ProgressEvent } from "@/core/schemas/stream";

// The analyze route's steps, in the order it reports them.
export const ANALYZE_STEPS = [
  "contact",
  "experience",
  "projects",
  "education",
  "skills",
] as const;
type AnalyzeStepId = (typeof ANALYZE_STEPS)[number];

const count = (event: ProgressEvent, key: string) =>
  Number(event.values?.[key] ?? 0);

type AnalyzeStepProps = {
  /** Progress events of the current run, in arrival order. */
  progress: ProgressEvent[];
  error: ErrorCode | null;
  onRetry: () => void;
  onBack: () => void;
};

/**
 * Step 2: the streamed progress. The list is there from the first render, so
 * its live region announces each step as it completes.
 */
export function AnalyzeStep({
  progress,
  error,
  onRetry,
  onBack,
}: AnalyzeStepProps) {
  const t = useTranslations("analyze");
  const tp = useTranslations("progress.analyze");
  const errorMessage = useErrorMessage();

  const done = new Map(progress.map((event) => [event.id, event]));
  const last = progress.at(-1);
  const percent = last ? (last.step / last.total) * 100 : 0;

  const detail = (id: AnalyzeStepId, event: ProgressEvent) => {
    switch (id) {
      case "contact":
        return tp("contact.detail", { links: count(event, "links") });
      case "experience":
        return tp("experience.detail", { count: count(event, "count") });
      case "projects":
        return tp("projects.detail", { count: count(event, "count") });
      case "education":
        return tp("education.detail", { count: count(event, "count") });
      case "skills":
        return tp("skills.detail", { count: count(event, "count") });
    }
  };

  // The first step not done yet is the one running, unless the run failed.
  const running =
    error === null ? ANALYZE_STEPS.find((id) => !done.has(id)) : undefined;
  const items: ProgressItem[] = ANALYZE_STEPS.map((id) => {
    const event = done.get(id);
    return {
      label: tp(`${id}.label`),
      detail: event && detail(id, event),
      state: event ? "done" : id === running ? "active" : "pending",
    };
  });

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-6">
        <p className="text-body text-ink-muted">{t("intro")}</p>
        <ProgressList items={items} percent={percent} />
        {error !== null && (
          <p
            role="alert"
            className="bg-danger-subtle text-body text-danger flex gap-2 rounded-lg p-3"
          >
            <IconAlert className="mt-0.5 size-5 shrink-0" />
            {/* A refusal on this step means the CV could not be read. */}
            {error === "refused" ? t("refused") : errorMessage(error)}
          </p>
        )}
      </Card>
      {error !== null && (
        // The same action row as the upload step, below the card.
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button onClick={onRetry}>{t("retry")}</Button>
          <Button variant="ghost" onClick={onBack}>
            {t("back")}
          </Button>
        </div>
      )}
    </div>
  );
}
