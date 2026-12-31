"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useId, useRef, useState, type DragEvent, type FormEvent } from "react";

import {
  IconAlert,
  IconFile,
  IconSparkle,
  IconUpload,
  IconX,
} from "@/components/icons";
import { useErrorMessage } from "@/components/stream/error-message";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { validateUpload } from "@/core/files";
import { cn } from "@/lib/cn";

// The same check the server runs, so a file it would refuse is never sent.
// The server stays the authority.

const SIGNATURE_BYTES = 8;
// What a browser that knows no type for the file declares: "not declared".
const GENERIC_MIME = "application/octet-stream";
const ACCEPT =
  ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const NAME_MAX = 60;
const KIB = 1024;
const MIB = 1024 * 1024;

async function checkFile(file: File) {
  const head = new Uint8Array(
    await file.slice(0, SIGNATURE_BYTES).arrayBuffer(),
  );
  return validateUpload({
    name: file.name,
    type: file.type === GENERIC_MIME ? "" : file.type,
    size: file.size,
    head,
  });
}

/** "182 KB" below 1 MB, "1.5 MB" from there; binary units, like the limit. */
function useFileSize() {
  const t = useTranslations("fileSize");
  const format = useFormatter();
  return (bytes: number) =>
    bytes < MIB
      ? t("kb", { size: format.number(Math.max(1, Math.round(bytes / KIB))) })
      : t("mb", {
          size: format.number(bytes / MIB, { maximumFractionDigits: 1 }),
        });
}

type UploadStepProps = {
  initialName: string;
  onAnalyze: (profileName: string, file: File) => void;
  /** Edit mode: Cancel goes back to the saved profile instead of Profiles. */
  onCancel?: (() => void) | undefined;
};

/** Step 1: the profile name and the CV file, checked before anything is sent. */
export function UploadStep({
  initialName,
  onAnalyze,
  onCancel,
}: UploadStepProps) {
  const t = useTranslations("upload");
  const errorMessage = useErrorMessage();
  const fileSize = useFileSize();

  const [name, setName] = useState(initialName);
  const [nameError, setNameError] = useState<string | undefined>();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [dragging, setDragging] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  // Only the latest choice may set the file, however long a check takes.
  const choice = useRef(0);

  const id = useId();
  const nameId = `${id}-name`;
  const titleId = `${id}-title`;
  const dragId = `${id}-drag`;
  const typesId = `${id}-types`;
  const errorId = `${id}-error`;

  async function choose(chosen: File | undefined) {
    if (chosen === undefined) return;
    const current = ++choice.current;
    const check = await checkFile(chosen);
    if (current !== choice.current) return;
    if (check.ok) {
      setFile(chosen);
      setFileError(undefined);
    } else {
      setFile(null);
      setFileError(errorMessage(check.code));
    }
  }

  function remove() {
    choice.current++;
    setFile(null);
    setFileError(undefined);
    fileRef.current?.focus();
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void choose(event.dataTransfer.files[0]);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    const missingName = trimmed === "";
    const missingFile = file === null;
    setNameError(missingName ? t("nameRequired") : undefined);
    if (missingFile && fileError === undefined) setFileError(t("fileRequired"));

    if (missingName) document.getElementById(nameId)?.focus();
    else if (missingFile) fileRef.current?.focus();
    else onAnalyze(trimmed, file);
  }

  const describedBy = [typesId, fileError && errorId].filter(Boolean).join(" ");

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      <Card className="flex flex-col gap-6">
        <TextField
          id={nameId}
          label={t("nameLabel")}
          hint={t("nameHint")}
          error={nameError}
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={NAME_MAX}
          autoComplete="off"
        />

        <div className="flex flex-col gap-1.5">
          <div
            role="group"
            aria-labelledby={titleId}
            aria-describedby={dragId}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center",
              dragging
                ? "border-primary bg-primary-subtle"
                : "border-border bg-background",
            )}
          >
            <span className="bg-primary-subtle flex size-12 items-center justify-center rounded-full">
              <IconUpload className="text-primary size-6" />
            </span>
            <h2 id={titleId} className="text-title-s text-ink">
              {t("dropTitle")}
            </h2>
            <p id={dragId} className="sr-only">
              {t("dropHint")}
            </p>
            <p id={typesId} className="text-body-s text-ink-muted">
              {t("fileTypes")}
            </p>
            <label
              className={cn(
                buttonClasses("secondary"),
                // The input is visually hidden: its focus ring shows on the label.
                "has-[:focus-visible]:outline-primary cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2",
              )}
            >
              {t("chooseFile")}
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPT}
                className="sr-only"
                aria-describedby={describedBy}
                aria-invalid={fileError ? true : undefined}
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  // Lets the same file be chosen again after a removal.
                  event.target.value = "";
                  void choose(chosen);
                }}
              />
            </label>
          </div>

          {file && (
            <div className="border-border bg-surface mt-2 flex items-center gap-3 rounded-lg border p-3">
              <IconFile className="text-primary size-6 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-body text-ink truncate">{file.name}</span>
                <span className="text-body-s text-ink-muted">
                  {t("ready", { size: fileSize(file.size) })}
                </span>
              </div>
              <button
                type="button"
                onClick={remove}
                aria-label={t("removeFile", { name: file.name })}
                className="text-ink-muted hover:bg-primary-subtle flex size-11 shrink-0 items-center justify-center rounded-lg"
              >
                <IconX className="size-5" />
              </button>
            </div>
          )}

          {fileError && (
            <p
              id={errorId}
              role="alert"
              className="text-body-s text-danger flex gap-1.5"
            >
              <IconAlert className="mt-0.5 size-4 shrink-0" />
              {fileError}
            </p>
          )}
        </div>
      </Card>

      {/* Below the card: full width and stacked on phones, in a row from sm. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit">
          <IconSparkle className="size-5" />
          {t("submit")}
        </Button>
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel}>
            {t("cancel")}
          </Button>
        ) : (
          <Button href="/profiles" variant="ghost">
            {t("cancel")}
          </Button>
        )}
      </div>
    </form>
  );
}
