"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { IconPencil, IconTrash } from "@/components/icons";
import { Button } from "@/components/ui/button";

import { useReviewForm } from "./context";
import { fieldId } from "./form-state";

type ItemCardProps = {
  /** React key of the item: what the expanded state is kept by. */
  itemKey: string;
  /** Field path of the item, e.g. "content.experience.0". */
  path: string;
  title: string;
  details?: string;
  /** The first field's id: focused when the card opens. */
  firstFieldId: string;
  /** Where focus goes once the item is deleted. */
  afterDeleteId: string;
  onDelete: () => void;
  children: ReactNode;
};

/**
 * An experience, project or education entry: a compact card whose pencil
 * button expands it in place into its fields; "Done" collapses it again.
 */
export function ItemCard({
  itemKey,
  path,
  title,
  details,
  firstFieldId,
  afterDeleteId,
  onDelete,
  children,
}: ItemCardProps) {
  const t = useTranslations("profileForm.item");
  const { isExpanded, setExpanded, focusLater, errors } = useReviewForm();
  const expanded = isExpanded(itemKey);
  const id = fieldId(path);
  const editId = `${id}-edit`;
  const hasError = Object.keys(errors).some((key) =>
    key.startsWith(`${path}.`),
  );

  return (
    <li
      id={id}
      tabIndex={-1}
      className="border-border bg-surface rounded-xl border p-4"
    >
      {expanded ? (
        <div role="group" aria-label={title} className="flex flex-col gap-4">
          <p className="text-title-s text-ink">{title}</p>
          {children}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <button
              type="button"
              aria-label={t("delete", { item: title })}
              onClick={() => {
                focusLater(afterDeleteId);
                onDelete();
              }}
              className="text-body text-danger hover:bg-danger-subtle inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-semibold"
            >
              <IconTrash className="size-5" />
              {t("deleteShort")}
            </button>
            <Button
              variant="secondary"
              onClick={() => {
                setExpanded(itemKey, false);
                focusLater(editId);
              }}
            >
              {t("done")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-title-s text-ink break-words">{title}</p>
            {details && (
              <p className="text-body-s text-ink-muted break-words">
                {details}
              </p>
            )}
            {hasError && (
              <p className="text-body-s text-danger">{t("hasErrors")}</p>
            )}
          </div>
          <button
            id={editId}
            type="button"
            aria-label={t("edit", { item: title })}
            aria-expanded={false}
            onClick={() => {
              setExpanded(itemKey, true);
              focusLater(firstFieldId);
            }}
            className="text-primary hover:bg-primary-subtle flex size-11 shrink-0 items-center justify-center rounded-lg"
          >
            <IconPencil className="size-5" />
          </button>
        </div>
      )}
    </li>
  );
}
