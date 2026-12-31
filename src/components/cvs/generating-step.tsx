"use client";

import { useTranslations } from "next-intl";

import { IconAlert } from "@/components/icons";
import { useErrorMessage } from "@/components/stream/error-message";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProgressList, type ProgressItem } from "@/components/ui/progress-list";
import type { ErrorCode } from "@/core/errors";
import type { ProgressEvent } from "@/core/schemas/stream";

// The generate route's steps, in the order it reports them.
export const GENERATE_STEPS = [
  "keywords",
  "requirements",
  "write",
  "score",
] as const;
type GenerateStepId = (typeof GENERATE_STEPS)[number];

type GeneratingStepProps = {
  /** Progress events of the current run, in arrival order. */
  progress: ProgressEvent[];
  error: ErrorCode | null;
  /** `check_failed` only: "<rule> at <path>" for each broken rule. */
  violations: string[];
  onRetry: () => void;
  onBack: () => void;
};

/**
 * Step 2: the streamed progress. The list is there from the first render, so
 * its live region announces each step as it completes.
 */
export function GeneratingStep({
  progress,
  error,
  violations,
  onRetry,
  onBack,
}: GeneratingStepProps) {
  const t = useTranslations("generate");
  const tp = useTranslations("progress.generate");
  const errorMessage = useErrorMessage();

  const last = progress.at(-1);
  const percent = last ? (last.step / last.total) * 100 : 0;
  // Steps only move forward, so every step up to the last one reported is done.
  const reached = last?.step ?? 0;
  const requirements = progress.find(({ id }) => id === "requirements");

  const detail = (id: GenerateStepId): string | undefined => {
    switch (id) {
      case "keywords":
        // The requirement count arrives with the next step.
        return requirements
          ? tp("keywords.detail", {
              count: Number(requirements.values?.count ?? 0),
            })
          : undefined;
      case "requirements":
        return tp("requirements.detail", {
          profileName: String(requirements?.values?.profileName ?? ""),
        });
      case "write":
        return tp("write.detail");
      case "score":
        return undefined;
    }
  };

  // The first step not done yet is the one running, unless the run failed.
  const running = error === null ? GENERATE_STEPS[reached] : undefined;
  const items: ProgressItem[] = GENERATE_STEPS.map((id, index) => {
    const isDone = index < reached;
    return {
      label: tp(`${id}.label`),
      detail: isDone ? detail(id) : undefined,
      state: isDone ? "done" : id === running ? "active" : "pending",
    };
  });

  return (
    <Card className="flex flex-col gap-6">
      <p className="text-body text-ink-muted">{t("intro")}</p>
      <ProgressList items={items} percent={percent} />
      {error !== null && (
        <div className="flex flex-col gap-4">
          <div
            role="alert"
            className="bg-danger-subtle text-body text-danger flex gap-2 rounded-lg p-3"
          >
            <IconAlert className="mt-0.5 size-5 shrink-0" />
            <div className="flex min-w-0 flex-col gap-2">
              <p>{errorMessage(error)}</p>
              {error === "check_failed" && violations.length > 0 && (
                <>
                  <p>{t("violations")}</p>
                  <ul className="text-body-s list-disc pl-5 font-mono break-words">
                    {violations.map((line, index) => (
                      <li key={`${index}-${line}`}>{line}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onBack}>
              {t("back")}
            </Button>
            <Button onClick={onRetry}>{t("retry")}</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
