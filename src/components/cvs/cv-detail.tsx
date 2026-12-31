"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { deleteCv } from "@/app/actions/cvs";
import { IconAlert, IconSpinner, IconTrash } from "@/components/icons";
import { useErrorMessage } from "@/components/stream/error-message";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { SavedCvSnapshot } from "@/core/schemas/snapshot";

import { useJobText } from "./job-heading";
import { ResultsView } from "./results-view";

export type CvDetailProps = {
  cvId: string;
  snapshot: SavedCvSnapshot;
  createdAt: Date;
  /** The reference time for whether "Created <date>" needs its year. */
  now: Date;
};

/** A saved CV: the results from its snapshot, with Delete CV. */
export function CvDetail({ cvId, snapshot, createdAt, now }: CvDetailProps) {
  const jobText = useJobText();
  return (
    // The same column as the results right after generating.
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-12 md:py-10">
      <ResultsView
        mode="saved"
        snapshot={snapshot}
        cvId={cvId}
        createdAt={createdAt}
        now={now}
        actions={
          <DeleteCv
            id={cvId}
            heading={jobText.heading(snapshot.generation.job)}
          />
        }
      />
    </div>
  );
}

/** "Delete CV", behind a confirm dialog naming the CV. */
function DeleteCv({ id, heading }: { id: string; heading: string }) {
  const t = useTranslations("cvDetail");
  const errorMessage = useErrorMessage();
  const [, startTransition] = useTransition();
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  // Set at once, for a second confirm that comes before React re-renders.
  const lock = useRef(false);

  function confirm() {
    if (lock.current) return;
    lock.current = true;
    setDeleting(true);
    setFailed(false);
    startTransition(async () => {
      try {
        // Goes to My CVs when done.
        await deleteCv(id);
      } catch (error) {
        // The redirect itself arrives as an error; let Next handle it.
        unstable_rethrow(error);
        lock.current = false;
        setDeleting(false);
        setFailed(true);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2 sm:max-w-xs">
      <ConfirmDialog
        title={t("deleteTitle", { heading })}
        description={t("deleteDescription")}
        confirmLabel={t("deleteConfirm")}
        onConfirm={confirm}
        disabled={deleting}
        triggerLabel={
          <>
            <IconTrash className="size-5" />
            {t("delete")}
          </>
        }
      />
      <div role="status" className="text-body text-ink-muted">
        {deleting && (
          <span className="flex items-center gap-2">
            <IconSpinner className="size-5 shrink-0 motion-safe:animate-spin" />
            {t("deleting")}
          </span>
        )}
      </div>
      {failed && (
        <p
          role="alert"
          className="border-danger bg-danger-subtle text-body text-danger flex gap-2 rounded-lg border p-3"
        >
          <IconAlert className="mt-0.5 size-5 shrink-0" />
          {errorMessage("unknown")}
        </p>
      )}
    </div>
  );
}
