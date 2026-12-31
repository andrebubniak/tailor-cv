"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";

import { saveProfile, type SaveProfileResult } from "@/app/actions/profiles";
import { IconAlert } from "@/components/icons";
import { useErrorMessage } from "@/components/stream/error-message";
import { Button } from "@/components/ui/button";
import type { ErrorCode } from "@/core/errors";
import { validateProfileForm, type FieldErrors } from "@/core/profile-form";
import type { ProfileContentInput, ProfileForm } from "@/core/schemas/profile";

import { Basics } from "./basics";
import { ReviewFormContext, type ReviewFormContextValue } from "./context";
import { EducationList } from "./education-list";
import { ExperienceList } from "./experience-list";
import { fieldId, fromEditor, toEditor, type EditorState } from "./form-state";
import { ProjectList } from "./project-list";
import { SkillsEditor } from "./skills-editor";
import { Summary } from "./summary";

const SUMMARY_ID = "review-form-errors";
const FAILURE_ID = "review-form-failure";
const ITEM_PATH = /^content\.(experience|projects|education)\.(\d+)(?:\.|$)/;

type ReviewFormProps = {
  /** A stored profile (edit) or an imported draft (new). */
  initial: { name: string; tagline: string; content: ProfileContentInput };
  /** Set when editing a saved profile. */
  profileId?: string;
  /** A new CV upload waiting to be saved with the profile. */
  upload?: { pendingFileKey: string; sourceFileName: string };
  /** Shows "Upload a different CV"; gets the profile name as typed. */
  onUploadDifferent?: (profileName: string) => void;
  /** Locks Save and "Upload a different CV" (edit: while deleting). */
  disabled?: boolean;
  /** Told when a save starts and when it ends without leaving the page. */
  onPendingChange?: (pending: boolean) => void;
};

/** The field a path names; for a list item without one, the nearest parent. */
function findTarget(path: string): HTMLElement | null {
  for (let current = path; current !== "";) {
    const id = fieldId(current);
    const element =
      document.getElementById(id) ?? document.getElementById(`${id}-heading`);
    if (element) return element;
    const dot = current.lastIndexOf(".");
    current = dot === -1 ? "" : current.slice(0, dot);
  }
  return null;
}

/** "Experience 2, Start" for the error summary. */
function useFieldLabel() {
  const t = useTranslations("profileForm");
  return (path: string): string => {
    if (path === "name") return t("basics.profileName");
    if (path === "tagline") return t("basics.tagline");
    const [root, section, a, b, c] = path.split(".");
    if (root !== "content") return t("errorSummary.form");
    const n = Number(a) + 1;
    switch (section) {
      case "contact": {
        const field = a === "links" ? b : a;
        switch (field) {
          case "fullName":
          case "email":
          case "phone":
          case "linkedin":
          case "github":
          case "portfolio":
            return t(`basics.${field}`);
          default:
            return t("basics.title");
        }
      }
      case "summary":
        return t("summary.label");
      case "skills":
        return t("skills.label");
      case "experience": {
        if (a === undefined) return t("experience.title");
        const item = t("experience.item", { n });
        switch (b) {
          case "role":
          case "company":
            return `${item}, ${t(`experience.${b}`)}`;
          case "start":
          case "end":
            return `${item}, ${t(`dates.${b}`)}`;
          case "bullets":
            return `${item}, ${
              c === undefined
                ? t("experience.bullets")
                : t("experience.bullet", { n: Number(c) + 1 })
            }`;
          default:
            return item;
        }
      }
      case "projects": {
        if (a === undefined) return t("projects.title");
        const item = t("projects.item", { n });
        switch (b) {
          case "name":
          case "technologies":
          case "description":
            return `${item}, ${t(`projects.${b}`)}`;
          default:
            return item;
        }
      }
      case "education": {
        if (a === undefined) return t("education.title");
        const item = t("education.item", { n });
        switch (b) {
          case "degree":
          case "institution":
          case "startYear":
          case "endYear":
            return `${item}, ${t(`education.${b}`)}`;
          default:
            return item;
        }
      }
      default:
        return t("errorSummary.form");
    }
  };
}

/**
 * The profile review form, for an imported draft or a saved profile. Save
 * checks it here first, then saveProfile checks it again and stores it.
 */
export function ReviewForm({
  initial,
  profileId,
  upload,
  onUploadDifferent,
  disabled = false,
  onPendingChange,
}: ReviewFormProps) {
  const t = useTranslations("profileForm");
  const tAll = useTranslations();
  const errorMessage = useErrorMessage();
  const fieldLabel = useFieldLabel();
  const router = useRouter();

  const [state, setState] = useState<EditorState>(() => toEditor(initial));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<ErrorCode | null>(null);
  const [expanded, setExpandedKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [pending, startTransition] = useTransition();
  // Set at once, so a second submit before React re-renders does nothing.
  const saving = useRef(false);

  const focusTarget = useRef<(() => HTMLElement | null) | null>(null);
  useEffect(() => {
    const find = focusTarget.current;
    if (find === null) return;
    focusTarget.current = null;
    find()?.focus();
  });
  const focusLater = (id: string) => {
    focusTarget.current = () => document.getElementById(id);
  };

  const errorFor = (path: string) => {
    const key = errors[path];
    return key === undefined ? undefined : tAll(key);
  };
  const setExpanded = (key: string, open: boolean) =>
    setExpandedKeys((keys) => {
      const next = new Set(keys);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });

  /**
   * Opens the items these field paths are in, so their fields are shown.
   * Returns whether any was closed (the form then renders again).
   */
  function expandFor(paths: string[]): boolean {
    const keys = paths.flatMap((path) => {
      const match = ITEM_PATH.exec(path);
      if (!match) return [];
      const list = state[match[1] as "experience" | "projects" | "education"];
      const item = list[Number(match[2])];
      return item && !expanded.has(item.key) ? [item.key] : [];
    });
    if (keys.length === 0) return false;
    setExpandedKeys((open) => new Set([...open, ...keys]));
    return true;
  }

  function goToField(path: string) {
    if (expandFor([path])) focusTarget.current = () => findTarget(path);
    else findTarget(path)?.focus();
  }

  function showErrors(fieldErrors: FieldErrors) {
    setErrors(fieldErrors);
    expandFor(Object.keys(fieldErrors));
    focusLater(SUMMARY_ID);
  }

  const context: ReviewFormContextValue = {
    errors,
    errorFor,
    clearErrors: (prefix) =>
      setErrors((current) => {
        const kept = Object.entries(current).filter(
          ([path]) => path !== prefix && !path.startsWith(`${prefix}.`),
        );
        return kept.length === Object.keys(current).length
          ? current
          : Object.fromEntries(kept);
      }),
    focusLater,
    isExpanded: (key) => expanded.has(key),
    setExpanded,
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || disabled) return;
    const values: ProfileForm = {
      ...fromEditor(state),
      ...(profileId !== undefined && { profileId }),
      ...(upload !== undefined && upload),
    };
    setFailure(null);
    const local = validateProfileForm(values);
    if (!local.ok) {
      showErrors(local.fieldErrors);
      return;
    }

    saving.current = true;
    onPendingChange?.(true);
    startTransition(async () => {
      let result: SaveProfileResult;
      try {
        result = await saveProfile(values);
      } catch {
        result = { ok: false, code: "unknown", fieldErrors: {} };
      }
      if (result.ok) {
        // Stays "saving" until the Profiles page replaces this one.
        router.push("/profiles");
        return;
      }
      saving.current = false;
      onPendingChange?.(false);
      if (result.code !== undefined) {
        setErrors(result.fieldErrors);
        setFailure(result.code);
        focusLater(FAILURE_ID);
      } else {
        showErrors(result.fieldErrors);
      }
    });
  }

  const errorList = Object.entries(errors);
  const set = (change: Partial<EditorState>) =>
    setState((current) => ({ ...current, ...change }));

  return (
    <ReviewFormContext value={context}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-6">
        {upload && (
          <p className="bg-secondary-subtle text-body text-ink rounded-lg p-3">
            {tAll("newProfile.review.banner", { file: upload.sourceFileName })}
          </p>
        )}

        {failure && (
          <div
            id={FAILURE_ID}
            role="alert"
            tabIndex={-1}
            className="border-danger bg-danger-subtle text-body text-danger flex gap-2 rounded-lg border p-3"
          >
            <IconAlert className="mt-0.5 size-5 shrink-0" />
            <p>{errorMessage(failure)}</p>
          </div>
        )}

        {errorList.length > 0 && failure === null && (
          <div
            id={SUMMARY_ID}
            role="alert"
            tabIndex={-1}
            aria-labelledby={`${SUMMARY_ID}-title`}
            className="border-danger bg-danger-subtle flex flex-col gap-2 rounded-lg border p-4"
          >
            <h2
              id={`${SUMMARY_ID}-title`}
              className="text-title-s text-danger flex items-center gap-2"
            >
              <IconAlert className="size-5 shrink-0" />
              {t("errorSummary.title", { count: errorList.length })}
            </h2>
            <ul className="flex list-disc flex-col gap-1 pl-6">
              {errorList.map(([path, key]) => (
                <li key={path} className="text-body text-danger">
                  <a
                    href={`#${fieldId(path)}`}
                    className="underline underline-offset-2"
                    onClick={(event) => {
                      event.preventDefault();
                      goToField(path);
                    }}
                  >
                    {fieldLabel(path)}: {tAll(key)}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <Basics
          name={state.name}
          tagline={state.tagline}
          contact={state.contact}
          onChange={set}
        />
        <Summary
          text={state.summary}
          onChange={(summary) => set({ summary })}
        />
        <ExperienceList
          items={state.experience}
          onChange={(experience) => set({ experience })}
        />
        <ProjectList
          items={state.projects}
          onChange={(projects) => set({ projects })}
        />
        <EducationList
          items={state.education}
          onChange={(education) => set({ education })}
        />
        <SkillsEditor
          skills={state.skills}
          onChange={(skills) => set({ skills })}
        />

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          {onUploadDifferent && (
            <Button
              variant="secondary"
              disabled={pending || disabled}
              onClick={() => onUploadDifferent(state.name)}
            >
              {t("uploadDifferent")}
            </Button>
          )}
          <Button type="submit" disabled={pending || disabled}>
            {pending ? t("saving") : t("save")}
          </Button>
        </div>
      </form>
    </ReviewFormContext>
  );
}
