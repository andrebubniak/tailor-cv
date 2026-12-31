"use client";

import { useTranslations } from "next-intl";
import { useEffect, useReducer, useRef } from "react";

import { useNdjsonRequest } from "@/components/stream/use-ndjson";
import { Card } from "@/components/ui/card";
import { Stepper } from "@/components/ui/stepper";
import type { ErrorCode } from "@/core/errors";
import type { ProfileDraftContent } from "@/core/schemas/profile";
import {
  AnalyzeEventSchema,
  type AnalyzeEvent,
  type ProgressEvent,
} from "@/core/schemas/stream";

import { AnalyzeStep } from "./analyze-step";
import { UploadStep } from "./upload-step";

/** What the analysis hands to the review step. Nothing is saved yet. */
export type AnalyzedDraft = {
  profileName: string;
  tagline: string;
  content: ProfileDraftContent;
  /** The uploaded file, waiting in pending/ until the profile is saved. */
  pendingFileKey: string;
  sourceFileName: string;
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
  | { step: "review"; draft: AnalyzedDraft };

export type WizardStep = WizardState["step"];

type AnalyzeResult = Extract<AnalyzeEvent, { type: "result" }>;

export type WizardAction =
  | { type: "analyze"; profileName: string; file: File }
  | { type: "retry" }
  | { type: "progress"; event: ProgressEvent }
  | { type: "failed"; code: ErrorCode }
  | { type: "analyzed"; result: AnalyzeResult }
  | { type: "backToUpload" };

const STEPS: WizardStep[] = ["upload", "analyze", "review"];

const INITIAL_STATE: WizardState = { step: "upload", profileName: "" };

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
          pendingFileKey,
          sourceFileName,
        },
      };
    }
    case "backToUpload":
      // Keeps the name; the file has to be chosen again.
      return state.step === "analyze"
        ? { step: "upload", profileName: state.profileName }
        : state;
  }
}

// PLACEHOLDER until the review form exists: it only proves the draft arrives.
function ReviewPlaceholder({ draft }: { draft: AnalyzedDraft }) {
  const t = useTranslations("newProfile.review");
  return (
    <Card>
      <p className="bg-secondary-subtle text-body text-ink rounded-lg p-3">
        {t("banner", { file: draft.sourceFileName })}
      </p>
    </Card>
  );
}

/** The New profile flow: upload a CV, watch it being read, review the draft. */
export function ProfileWizard() {
  const t = useTranslations("newProfile");
  const [state, dispatchToReact] = useReducer(wizardReducer, INITIAL_STATE);
  // The same reducer, run at once: handlers read it to refuse a second start
  // that comes before React re-renders (a double click or double submit).
  const latest = useRef<WizardState>(INITIAL_STATE);
  const dispatch = (action: WizardAction) => {
    latest.current = wizardReducer(latest.current, action);
    dispatchToReact(action);
  };
  const { run, abort } = useNdjsonRequest();

  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(state.step);
  useEffect(() => {
    // Not on the first render: the page has just loaded.
    if (shownStep.current === state.step) return;
    shownStep.current = state.step;
    headingRef.current?.focus();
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

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-12 md:py-10">
      <Stepper
        steps={STEPS.map((step) => t(`steps.${step}`))}
        current={STEPS.indexOf(state.step)}
      />
      <h1 ref={headingRef} tabIndex={-1} className="text-title-xl text-ink">
        {t(`headings.${state.step}`)}
      </h1>

      {state.step === "upload" && (
        <UploadStep
          initialName={state.profileName}
          onAnalyze={(profileName, file) => {
            if (latest.current.step !== "upload") return;
            dispatch({ type: "analyze", profileName, file });
            void analyze(file);
          }}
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
            headingRef.current?.focus();
            void analyze(current.file);
          }}
          onBack={() => {
            abort();
            dispatch({ type: "backToUpload" });
          }}
        />
      )}
      {state.step === "review" && <ReviewPlaceholder draft={state.draft} />}
    </div>
  );
}
