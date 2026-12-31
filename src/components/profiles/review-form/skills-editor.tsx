"use client";

import { useTranslations } from "next-intl";
import { useState, type KeyboardEvent } from "react";

import { IconAlert } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { sameTerm } from "@/core/normalize";

import { useReviewForm } from "./context";
import { fieldId, LIMITS, newKey, type EditorSkill } from "./form-state";
import { FormSection } from "./section";

const SKILLS_PATH = "content.skills";

/** Same text ignoring case, or the same term once normalised ("React.js"). */
export const isDuplicate = (existing: string[], name: string) =>
  existing.some(
    (item) =>
      item.trim().toLowerCase() === name.toLowerCase() || sameTerm(item, name),
  );

type TagsEditorProps = {
  /** Field path of the list, e.g. "content.skills". */
  path: string;
  label: string;
  inputLabel: string;
  items: string[];
  max: number;
  onAdd: (name: string) => void;
  onRemove: (index: number) => void;
};

/**
 * Removable chips and an input that adds one on Enter (or the Add button).
 * A duplicate of an item already there is ignored. Used for skills and for
 * a project's tools and technologies.
 */
export function TagsEditor({
  path,
  label,
  inputLabel,
  items,
  max,
  onAdd,
  onRemove,
}: TagsEditorProps) {
  const t = useTranslations("profileForm.tags");
  const { errors, errorFor, focusLater } = useReviewForm();
  const [draft, setDraft] = useState("");
  const inputId = fieldId(path);
  const labelId = `${inputId}-label`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  // The list's own error, or the first one of its items.
  const itemError = Object.keys(errors).find((key) =>
    key.startsWith(`${path}.`),
  );
  const error = errorFor(path) ?? (itemError && errorFor(itemError));
  const full = items.length >= max;

  function add() {
    const name = draft.trim();
    if (name === "" || full) return;
    if (!isDuplicate(items, name)) onAdd(name);
    setDraft("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    // Enter adds the item; it never submits the form.
    event.preventDefault();
    add();
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p id={labelId} className="text-label text-ink">
        {label}
      </p>
      {items.length > 0 && (
        <ul aria-labelledby={labelId} className="flex flex-wrap gap-2">
          {items.map((item, index) => (
            <li key={`${index}-${item}`}>
              <Chip
                label={item}
                onRemove={() => {
                  onRemove(index);
                  focusLater(inputId);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <label htmlFor={inputId} className="text-body-s text-ink-muted mt-1">
        {inputLabel}
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          type="text"
          value={draft}
          maxLength={LIMITS.tag}
          disabled={full}
          autoComplete="off"
          enterKeyHint="done"
          aria-describedby={[hintId, error && errorId]
            .filter(Boolean)
            .join(" ")}
          aria-invalid={error ? true : undefined}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          className="border-border bg-surface text-body text-ink aria-invalid:border-danger min-h-11 w-full min-w-0 rounded-lg border px-3"
        />
        <Button variant="secondary" onClick={add} disabled={full}>
          {t("add")}
        </Button>
      </div>
      <p id={hintId} className="text-body-s text-ink-muted">
        {full ? t("full", { max }) : t("hint")}
      </p>
      {error && (
        <p id={errorId} className="text-body-s text-danger flex gap-1.5">
          <IconAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

/** The Skills section: the profile's skills as removable chips. */
export function SkillsEditor({
  skills,
  onChange,
}: {
  skills: EditorSkill[];
  onChange: (skills: EditorSkill[]) => void;
}) {
  const t = useTranslations("profileForm.skills");
  const { clearErrors } = useReviewForm();
  return (
    <FormSection path={SKILLS_PATH} title={t("title")}>
      <TagsEditor
        path={SKILLS_PATH}
        label={t("label")}
        inputLabel={t("add")}
        items={skills.map(({ name }) => name)}
        max={LIMITS.skills}
        onAdd={(name) => {
          clearErrors(SKILLS_PATH);
          onChange([...skills, { key: newKey(), name }]);
        }}
        onRemove={(removed) => {
          clearErrors(SKILLS_PATH);
          onChange(skills.filter((_, index) => index !== removed));
        }}
      />
    </FormSection>
  );
}
