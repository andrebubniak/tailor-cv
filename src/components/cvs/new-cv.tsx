"use client";

import { useTranslations } from "next-intl";
import { useEffect, useReducer, useRef } from "react";

import { useNdjsonRequest } from "@/components/stream/use-ndjson";
import { Stepper } from "@/components/ui/stepper";
import type { ErrorCode } from "@/core/errors";
import type { Job } from "@/core/schemas/ai";
import {
  GenerateEventSchema,
  type GenerateResult,
  type ProgressEvent,
} from "@/core/schemas/stream";

import { GeneratingStep } from "./generating-step";
import { useJobText } from "./job-heading";
import { JobForm, type JobInput, type NewCvProfile } from "./job-form";
import { ResultsView } from "./results-view";

export type { NewCvProfile } from "./job-form";

type Chosen = { input: JobInput; profile: NewCvProfile };

export type NewCvState =
  | { step: "job"; input?: JobInput }
  | (Chosen & {
      step: "generating";
      /** From the stream's `job` event, for the header only. */
      job: Job | null;
      progress: ProgressEvent[];
      error: ErrorCode | null;
      violations: string[];
    })
  | (Chosen & { step: "results"; result: GenerateResult });

export type NewCvStep = NewCvState["step"];

export type NewCvAction =
  | { type: "generate"; input: JobInput; profile: NewCvProfile }
  | { type: "retry" }
  | { type: "job"; job: Job }
  | { type: "progress"; event: ProgressEvent }
  | { type: "failed"; code: ErrorCode; violations?: string[] }
  | { type: "generated"; result: GenerateResult }
  | { type: "backToJob" };

const STEPS: NewCvStep[] = ["job", "generating", "results"];

const running = (chosen: Chosen): NewCvState => ({
  step: "generating",
  ...chosen,
  job: null,
  progress: [],
  error: null,
  violations: [],
});

/** job → generating → results. Actions that do not fit the step are ignored. */
export function newCvReducer(
  state: NewCvState,
  action: NewCvAction,
): NewCvState {
  switch (action.type) {
    case "generate":
      return state.step === "job"
        ? running({ input: action.input, profile: action.profile })
        : state;
    case "retry":
      return state.step === "generating" && state.error !== null
        ? running(state)
        : state;
    case "job":
      return state.step === "generating" && state.error === null
        ? { ...state, job: action.job }
        : state;
    case "progress":
      return state.step === "generating" && state.error === null
        ? { ...state, progress: [...state.progress, action.event] }
        : state;
    case "failed":
      return state.step === "generating" && state.error === null
        ? {
            ...state,
            error: action.code,
            violations: action.violations ?? [],
          }
        : state;
    case "generated":
      return state.step === "generating" && state.error === null
        ? {
            step: "results",
            input: state.input,
            profile: state.profile,
            result: action.result,
          }
        : state;
    case "backToJob":
      // Keeps both inputs.
      return state.step === "generating"
        ? { step: "job", input: state.input }
        : state;
  }
}

/** The New CV flow: job details, the streamed generation, the results. */
export function NewCv({ profiles }: { profiles: NewCvProfile[] }) {
  const t = useTranslations("newCv");
  const jobText = useJobText();
  const [state, dispatchToReact] = useReducer(newCvReducer, { step: "job" });
  // The same reducer, run at once: handlers read it to refuse a second start
  // that comes before React re-renders (a double click or double submit).
  const latest = useRef<NewCvState>(state);
  const dispatch = (action: NewCvAction) => {
    latest.current = newCvReducer(latest.current, action);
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

  async function generate(input: JobInput) {
    let ended = false;
    const outcome = await run(
      "/api/cvs/generate",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
      GenerateEventSchema,
      (event) => {
        switch (event.type) {
          case "job":
            dispatch({ type: "job", job: event.job });
            break;
          case "progress":
            dispatch({ type: "progress", event });
            break;
          case "result":
            ended = true;
            dispatch({ type: "generated", result: event.result });
            break;
          case "error":
            ended = true;
            dispatch({
              type: "failed",
              code: event.code,
              ...(event.violations && { violations: event.violations }),
            });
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
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:px-12 md:py-10">
      <Stepper
        steps={STEPS.map((step) => t(`steps.${step}`))}
        current={STEPS.indexOf(state.step)}
      />

      {state.step === "job" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className="text-title-xl text-ink">
            {t("headings.job")}
          </h1>
          <JobForm
            profiles={profiles}
            {...(state.input && { initial: state.input })}
            onGenerate={(input) => {
              const profile = profiles.find(({ id }) => id === input.profileId);
              if (latest.current.step !== "job" || profile === undefined) {
                return;
              }
              dispatch({ type: "generate", input, profile });
              void generate(input);
            }}
          />
        </>
      )}

      {state.step === "generating" && (
        <>
          <div>
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="text-title-xl text-ink"
            >
              {t("headings.generating")}
            </h1>
            {/* Fills in once the job description has been read. */}
            <p className="text-body text-ink-muted mt-1 min-h-6">
              {state.job && jobText.heading(state.job)}
            </p>
          </div>
          <GeneratingStep
            progress={state.progress}
            error={state.error}
            violations={state.violations}
            onRetry={() => {
              const current = latest.current;
              if (current.step !== "generating" || current.error === null) {
                return;
              }
              dispatch({ type: "retry" });
              // The button goes away with the error; keep focus on the step.
              headingRef.current?.focus();
              void generate(current.input);
            }}
            onBack={() => {
              abort();
              dispatch({ type: "backToJob" });
            }}
          />
        </>
      )}

      {state.step === "results" && (
        <ResultsView
          snapshot={{
            profile: state.profile.content,
            profileName: state.result.profileName,
            generation: state.result.generation,
            ats: state.result.ats,
            rewritten: state.result.rewritten,
            requirementsSummary: state.result.requirementsSummary,
          }}
          mode="unsaved"
          profileId={state.result.profileId}
          jobDescription={state.result.jobDescription}
          headingRef={headingRef}
        />
      )}
    </div>
  );
}
