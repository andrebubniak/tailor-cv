"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import type { Job } from "@/core/schemas/ai";

// The limit of a role or company name in a profile.
const MAX_LENGTH = 120;

const orNull = (value: string) => (value.trim() === "" ? null : value.trim());

type JobDetailsEditorProps = {
  id: string;
  job: Job;
  onApply: (job: Job) => void;
  onCancel: () => void;
};

/**
 * Title, company and location as read from the job description, for the
 * owner to correct before saving. An empty company or location means "not
 * stated". The language stays: the CV is written in it.
 */
export function JobDetailsEditor({
  id,
  job,
  onApply,
  onCancel,
}: JobDetailsEditorProps) {
  const t = useTranslations("results.edit");
  const [title, setTitle] = useState(job.title);
  const [company, setCompany] = useState(job.company ?? "");
  const [location, setLocation] = useState(job.location ?? "");
  const [titleError, setTitleError] = useState(false);
  const titleId = `${id}-title`;
  const focusTitle = () => document.getElementById(titleId)?.focus();

  // Opening the editor moves focus to its first field.
  useEffect(() => {
    document.getElementById(titleId)?.focus();
  }, [titleId]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (title.trim() === "") {
      setTitleError(true);
      focusTitle();
      return;
    }
    onApply({
      ...job,
      title: title.trim(),
      company: orNull(company),
      location: orNull(location),
    });
  }

  return (
    <form
      id={id}
      noValidate
      onSubmit={apply}
      aria-label={t("title")}
      className="border-border bg-surface flex flex-col gap-4 rounded-xl border p-4 md:p-6"
    >
      <TextField
        id={titleId}
        label={t("jobTitle")}
        value={title}
        maxLength={MAX_LENGTH}
        error={titleError ? t("titleRequired") : undefined}
        onChange={(event) => {
          setTitle(event.target.value);
          setTitleError(false);
        }}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <TextField
          label={t("company")}
          hint={t("notStatedHint")}
          value={company}
          maxLength={MAX_LENGTH}
          onChange={(event) => setCompany(event.target.value)}
        />
        <TextField
          label={t("location")}
          hint={t("notStatedHint")}
          value={location}
          maxLength={MAX_LENGTH}
          onChange={(event) => setLocation(event.target.value)}
        />
      </div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button type="submit">{t("done")}</Button>
      </div>
    </form>
  );
}
