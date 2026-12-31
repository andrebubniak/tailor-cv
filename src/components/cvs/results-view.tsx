"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type Ref,
} from "react";

import { saveCv, type SaveCvResult } from "@/app/actions/cvs";
import {
  IconAlert,
  IconDownload,
  IconPencil,
  IconSpinner,
} from "@/components/icons";
import { useErrorMessage } from "@/components/stream/error-message";
import { Button } from "@/components/ui/button";
import { buildCvDocument } from "@/core/cv-document";
import type { ErrorCode } from "@/core/errors";
import type { Job } from "@/core/schemas/ai";
import type { ProfileContent } from "@/core/schemas/profile";
import type { GenerateResult } from "@/core/schemas/stream";

import { AiWarning } from "./ai-warning";
import { AtsCard } from "./ats-card";
import { CvPreview } from "./cv-preview";
import { downloadPdf } from "./download-pdf";
import { GapList } from "./gap-list";
import { JobDetailsEditor } from "./job-details-editor";
import { useJobText } from "./job-heading";
import { RequirementsCard } from "./requirements-card";

type Common = {
  result: GenerateResult;
  /** The profile the CV was written from: the facts the preview renders. */
  profile: ProfileContent;
  /** Put on the page's h1, so a step change can move focus to it. */
  headingRef?: Ref<HTMLHeadingElement>;
};

export type ResultsViewProps = Common &
  (
    | { mode: "unsaved" }
    | {
        mode: "saved";
        /** The saved CV, for its PDF route. */
        cvId: string;
        createdAt?: Date;
        /** More actions next to Download PDF, e.g. Delete CV. */
        actions?: ReactNode;
      }
  );

type Busy = "save" | "download" | null;

/**
 * A tailored CV with its scores: right after generating ("unsaved": the job
 * details can be corrected, then saved) or from My CVs ("saved").
 */
export function ResultsView(props: ResultsViewProps) {
  const { result, profile, headingRef, mode } = props;
  const t = useTranslations("results");
  const format = useFormatter();
  const jobText = useJobText();
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const editorId = useId();

  const [job, setJob] = useState<Job>(result.generation.job);
  const generation = useMemo(
    () => ({ ...result.generation, job }),
    [result.generation, job],
  );
  const doc = useMemo(
    () => buildCvDocument(profile, generation, result.rewritten),
    [profile, generation, result.rewritten],
  );

  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  // The same, set at once, for a second click that comes before React
  // re-renders. Save and Download lock each other out.
  const lock = useRef<Busy>(null);
  const take = (next: Exclude<Busy, null>) => {
    if (lock.current !== null) return false;
    lock.current = next;
    setBusy(next);
    setError(null);
    return true;
  };
  const release = (code: ErrorCode | null) => {
    lock.current = null;
    setBusy(null);
    setError(code);
  };

  // Closing the editor returns focus to the button that opened it.
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  // Values typed in an open editor are not applied yet: neither button may
  // use the job details until it is closed.
  const locked = busy !== null || editing;

  async function download() {
    if (editing || !take("download")) return;
    const code =
      mode === "saved"
        ? await downloadPdf(`/api/cvs/${props.cvId}/pdf`, { method: "GET" })
        : await downloadPdf("/api/cvs/pdf", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ profileId: result.profileId, generation }),
          });
    release(code);
  }

  function save() {
    if (editing || !take("save")) return;
    startTransition(async () => {
      let saved: SaveCvResult;
      try {
        // Goes to the saved CV when done.
        saved = await saveCv({
          profileId: result.profileId,
          jobDescription: result.jobDescription,
          generation,
        });
      } catch (thrown) {
        // The redirect itself arrives as an error; let Next handle it.
        unstable_rethrow(thrown);
        release("unknown");
        return;
      }
      if (saved.ok) {
        // Stays locked until the saved CV's page replaces this one.
        router.push(`/cvs/${saved.id}`);
        return;
      }
      release(saved.code);
    });
  }

  const location = jobText.location(job);
  const meta =
    mode === "saved" && props.createdAt
      ? t("metaSaved", {
          location,
          profile: result.profileName,
          date: format.dateTime(props.createdAt, { dateStyle: "medium" }),
        })
      : t("meta", { location, profile: result.profileName });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="text-title-xl text-ink break-words"
          >
            {jobText.heading(job)}
          </h1>
          <p className="text-body text-ink-muted mt-1 break-words">{meta}</p>
          {mode === "unsaved" && (
            <Button
              ref={editButton}
              variant="ghost"
              className="mt-2 -ml-4"
              aria-expanded={editing}
              aria-controls={editing ? editorId : undefined}
              disabled={busy !== null}
              onClick={() => setEditing((open) => !open)}
            >
              <IconPencil className="size-5" />
              {t("edit.open")}
            </Button>
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
          <Button disabled={locked} onClick={() => void download()}>
            {busy === "download" ? (
              <IconSpinner className="size-5 motion-safe:animate-spin" />
            ) : (
              <IconDownload className="size-5" />
            )}
            {busy === "download" ? t("downloading") : t("download")}
          </Button>
          {mode === "unsaved" && (
            <Button variant="secondary" disabled={locked} onClick={save}>
              {busy === "save" && (
                <IconSpinner className="size-5 motion-safe:animate-spin" />
              )}
              {busy === "save" ? t("saving") : t("save")}
            </Button>
          )}
          {mode === "saved" && props.actions}
        </div>
      </div>

      {mode === "unsaved" && editing && (
        <JobDetailsEditor
          id={editorId}
          job={job}
          onApply={(edited) => {
            setJob(edited);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      )}

      {error !== null && (
        <p
          role="alert"
          className="border-danger bg-danger-subtle text-body text-danger flex gap-2 rounded-lg border p-3"
        >
          <IconAlert className="mt-0.5 size-5 shrink-0" />
          {errorMessage(error)}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <AtsCard ats={result.ats} />
        <RequirementsCard summary={result.requirementsSummary} />
      </div>
      <GapList requirements={generation.requirements} language={job.language} />
      <AiWarning />
      <CvPreview doc={doc} />
    </div>
  );
}
