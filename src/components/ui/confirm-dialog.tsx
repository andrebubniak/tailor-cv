"use client";

import { useTranslations } from "next-intl";
import { useId, useRef } from "react";

import { Button, type ButtonVariant } from "./button";

type ConfirmDialogProps = {
  /** Names the item, e.g. "Delete “Frontend”?". */
  title: string;
  description?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  /** Label of the button that opens the dialog. */
  triggerLabel: string;
  triggerVariant?: ButtonVariant;
};

/**
 * Native modal <dialog>: the browser traps focus and Esc closes it. Focus goes
 * back to whatever opened it, however it closes.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  onConfirm,
  triggerLabel,
  triggerVariant = "danger",
}: ConfirmDialogProps) {
  const t = useTranslations("dialog");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  function open() {
    openerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialogRef.current?.showModal();
    // The safe choice gets focus first.
    cancelRef.current?.focus();
  }

  function close() {
    dialogRef.current?.close();
  }

  return (
    <>
      <Button variant={triggerVariant} onClick={open}>
        {triggerLabel}
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        onClose={() => openerRef.current?.focus()}
        className="bg-surface text-ink backdrop:bg-ink/50 m-auto w-[calc(100%-2rem)] max-w-md rounded-xl p-6"
      >
        <h2 id={titleId} className="text-title-m">
          {title}
        </h2>
        {description && (
          <p id={descriptionId} className="text-body text-ink-muted mt-2">
            {description}
          </p>
        )}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button ref={cancelRef} variant="secondary" onClick={close}>
            {t("cancel")}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              onConfirm();
              close();
            }}
          >
            {confirmLabel ?? t("confirm")}
          </Button>
        </div>
      </dialog>
    </>
  );
}
