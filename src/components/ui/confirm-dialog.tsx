"use client";

import { useTranslations } from "next-intl";
import { useId, useRef, type ReactNode } from "react";

import { Button, type ButtonVariant } from "./button";

type ConfirmDialogProps = {
  /** Names the item, e.g. "Delete “Frontend”?". */
  title: string;
  description?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  /** Content of the button that opens the dialog; may include an icon. */
  triggerLabel: ReactNode;
  triggerVariant?: ButtonVariant;
  triggerClassName?: string;
  /** Disables the trigger, e.g. while another action on the item runs. */
  disabled?: boolean;
};

/**
 * Native modal <dialog>: the browser traps focus and Esc closes it. Focus goes
 * back to the trigger, however it closes.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  onConfirm,
  triggerLabel,
  triggerVariant = "danger",
  triggerClassName,
  disabled = false,
}: ConfirmDialogProps) {
  const t = useTranslations("dialog");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  function open() {
    dialogRef.current?.showModal();
    // The safe choice gets focus first.
    cancelRef.current?.focus();
  }

  // Not document.activeElement: Safari and Firefox on macOS do not focus a
  // button on click.
  function focusTrigger() {
    if (triggerRef.current?.isConnected) triggerRef.current.focus();
  }

  function close() {
    dialogRef.current?.close();
    // Right away too, as browsers fire "close" a task later.
    focusTrigger();
  }

  return (
    <>
      <Button
        ref={triggerRef}
        variant={triggerVariant}
        className={triggerClassName}
        disabled={disabled}
        onClick={open}
      >
        {triggerLabel}
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        onClose={focusTrigger}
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
