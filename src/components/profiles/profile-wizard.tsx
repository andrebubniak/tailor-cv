"use client";

import { useTranslations } from "next-intl";
import { useEffect, useReducer, useRef, type ReactNode } from "react";

import Link from "next/link";

import { IconChevronLeft } from "@/components/icons";
import { useNdjsonRequest } from "@/components/stream/use-ndjson";
import { Stepper } from "@/components/ui/stepper";
import type { ErrorCode } from "@/core/errors";
import type { ProfileContentInput } from "@/core/schemas/profile";
import {
  AnalyzeEventSchema,
  type AnalyzeEvent,
  type ProgressEvent,
} from "@/core/schemas/stream";

import { AnalyzeStep } from "./analyze-step";
import { ReviewForm } from "./review-form/review-form";
import { UploadStep } from "./upload-step";

/** What the review step shows: an analyzed CV, or a saved profile (edit). */
export type ReviewDraft = {
  profileName: string;
  tagline: string;
  content: ProfileContentInput;
  /** A new CV, waiting in pending/ until the profile is saved. */
  upload?: { pendingFileKey: string; sourceFileName: string };
};

/** A saved profile, for edit mode. */
export type EditedProfile = {
  id: string;
  name: string;
  tagline: string;
  content: ProfileContentInput;
};

export type WizardState =
  | { step: "upload"; profileName: string }
  | {
      step: "analyze";
      profileName: string;
      file: File;
      progress: ProgressEvent[];
      error: ErrorCode | null;
    }
  | { step: "review"; draft: ReviewDraft };

export type WizardStep = WizardState["step"];

type AnalyzeResult = Extract<AnalyzeEvent, { type: "result" }>;

export type WizardAction =
  | { type: "analyze"; profileName: string; file: File }
  | { type: "retry" }
  | { type: "progress"; event: ProgressEvent }
  | { type: "failed"; code: ErrorCode }
  | { type: "analyzed"; result: AnalyzeResult }
  | { type: "backToUpload" }
  | { type: "uploadDifferent"; profileName: string }
  | { type: "cancelUpload"; stored: ReviewDraft };

const STEPS: WizardStep[] = ["upload", "analyze", "review"];

const storedDraft = ({
  name,
  tagline,
  content,
}: EditedProfile): ReviewDraft => ({ profileName: name, tagline, content });

/** New: an empty upload step. Edit: the saved profile, in review. */
function initialState(profile: EditedProfile | undefined): WizardState {
  return profile === undefined
    ? { step: "upload", profileName: "" }
    : { step: "review", draft: storedDraft(profile) };
}

/** upload → analyze → review. Actions that do not fit the step are ignored. */
export function wizardReducer(
  state: WizardState,
  action: WizardAction,
): WizardState {
  switch (action.type) {
    case "analyze":
      return state.step === "upload"
        ? {
            step: "analyze",
            profileName: action.profileName,
            file: action.file,
            progress: [],
            error: null,
          }
        : state;
    case "retry":
      return state.step === "analyze"
        ? { ...state, progress: [], error: null }
        : state;
    case "progress":
      return state.step === "analyze" && state.error === null
        ? { ...state, progress: [...state.progress, action.event] }
        : state;
    case "failed":
      return state.step === "analyze" && state.error === null
        ? { ...state, error: action.code }
        : state;
    case "analyzed": {
      if (state.step !== "analyze" || state.error !== null) return state;
      const { tagline, content, pendingFileKey, sourceFileName } =
        action.result;
      return {
        step: "review",
        draft: {
          profileName: state.profileName,
          tagline,
          content,
          upload: { pendingFileKey, sourceFileName },
        },
      };
    }
    case "backToUpload":
      // Keeps the name; the file has to be chosen again.
      return state.step === "analyze"
        ? { step: "upload", profileName: state.profileName }
        : state;
    case "uploadDifferent":
      // Drops the draft; keeps the name as typed in the review form.
      return state.step === "review"
        ? {
            step: "upload",
            profileName: action.profileName.trim() || state.draft.profileName,
          }
        : state;
    case "cancelUpload":
      // Edit mode: back to the saved profile, which nothing has changed.
      return state.step === "upload"
        ? { step: "review", draft: action.stored }
        : state;
  }
}

type ProfileWizardProps = {
  /**
   * Edit mode: opens on the review form with this saved profile. "Upload a
   * different CV" runs the same steps; the stored file is replaced only when
   * the profile is saved.
   */
  profile?: EditedProfile;
  /** Shown under the review form (edit mode: Delete profile). */
  reviewFooter?: ReactNode;
  /** Locks the review form's Save and "Upload a different CV". */
  reviewDisabled?: boolean;
  /** Told when a save of the review form starts and when it fails. */
  onSavePendingChange?: (pending: boolean) => void;
};

/**
 * The profile flow: upload a CV, watch it being read, review the draft. In
 * edit mode it starts at review, with the saved profile.
 */
export function ProfileWizard({
  profile,
  reviewFooter,
  reviewDisabled = false,
  onSavePendingChange,
}: ProfileWizardProps) {
  const t = useTranslations("newProfile");
  const tEdit = useTranslations("editProfile");
  const [state, dispatchToReact] = useReducer(
    wizardReducer,
    profile,
    initialState,
  );
  // The same reducer, run at once: handlers read it to refuse a second start
  // that comes before React re-renders (a double click or double submit).
  const latest = useRef<WizardState>(state);
  const dispatch = (action: WizardAction) => {
    latest.current = wizardReducer(latest.current, action);
    dispatchToReact(action);
  };
  const { run, abort } = useNdjsonRequest();

  // On a step change focus goes to the stepper, which names the new step;
  // with no stepper (edit mode, back on the saved profile), to the title.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepperRef = useRef<HTMLDivElement>(null);
  const shownStep = useRef(state.step);
  useEffect(() => {
    // Not on the first render: the page has just loaded.
    if (shownStep.current === state.step) return;
    shownStep.current = state.step;
    (stepperRef.current ?? headingRef.current)?.focus();
  }, [state.step]);

  async function analyze(file: File) {
    const body = new FormData();
    body.set("file", file);
    let ended = false;
    const outcome = await run(
      "/api/profiles/analyze",
      { method: "POST", body },
      AnalyzeEventSchema,
      (event) => {
        switch (event.type) {
          case "progress":
            dispatch({ type: "progress", event });
            break;
          case "result":
            ended = true;
            dispatch({ type: "analyzed", result: event });
            break;
          case "error":
            ended = true;
            dispatch({ type: "failed", code: event.code });
            break;
        }
      },
    );
    if (outcome.status === "error") {
      dispatch({ type: "failed", code: outcome.code });
    } else if (outcome.status === "done" && !ended) {
      // The stream closed without a result or an error.
      dispatch({ type: "failed", code: "unknown" });
    }
  }

  // Edit mode, before any new upload: just the form, no steps.
  const editingSaved =
    profile !== undefined &&
    state.step === "review" &&
    state.draft.upload === undefined;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-12 md:py-10">
      <div className="flex flex-col items-start gap-2">
        <Link
          href="/profiles"
          className="text-body-s text-primary -mx-1 inline-flex min-h-11 items-center gap-1 rounded-lg px-1 font-semibold hover:underline"
        >
          <IconChevronLeft className="size-4" />
          {t("back")}
        </Link>
        <h1 ref={headingRef} tabIndex={-1} className="text-title-xl text-ink">
          {profile ? tEdit("title") : t("title")}
        </h1>
        {!editingSaved && (
          <p className="text-body text-ink-muted">{t("subtitle")}</p>
        )}
      </div>
      {!editingSaved && (
        <Stepper
          ref={stepperRef}
          steps={STEPS.map((step) => t(`steps.${step}`))}
          current={STEPS.indexOf(state.step)}
        />
      )}

      {state.step === "upload" && (
        <UploadStep
          initialName={state.profileName}
          onAnalyze={(profileName, file) => {
            if (latest.current.step !== "upload") return;
            dispatch({ type: "analyze", profileName, file });
            void analyze(file);
          }}
          onCancel={
            profile &&
            (() => {
              if (latest.current.step !== "upload") return;
              dispatch({ type: "cancelUpload", stored: storedDraft(profile) });
            })
          }
        />
      )}
      {state.step === "analyze" && (
        <AnalyzeStep
          progress={state.progress}
          error={state.error}
          onRetry={() => {
            const current = latest.current;
            if (current.step !== "analyze" || current.error === null) return;
            dispatch({ type: "retry" });
            // The button goes away with the error; keep focus on the step.
            stepperRef.current?.focus();
            void analyze(current.file);
          }}
          onBack={() => {
            abort();
            dispatch({ type: "backToUpload" });
          }}
        />
      )}
      {state.step === "review" && (
        <>
          <ReviewForm
            initial={{
              name: state.draft.profileName,
              tagline: state.draft.tagline,
              content: state.draft.content,
            }}
            {...(profile && { profileId: profile.id })}
            {...(state.draft.upload && { upload: state.draft.upload })}
            disabled={reviewDisabled}
            {...(onSavePendingChange && {
              onPendingChange: onSavePendingChange,
            })}
            onUploadDifferent={(profileName) => {
              if (latest.current.step !== "review") return;
              dispatch({ type: "uploadDifferent", profileName });
            }}
          />
          {reviewFooter}
        </>
      )}
    </div>
  );
}
