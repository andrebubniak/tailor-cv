"use client";

import { useTranslations } from "next-intl";

import { IconX } from "@/components/icons";

/** A skill tag; removable when `onRemove` is set. */
export function Chip({
  label,
  onRemove,
}: {
  label: string;
  onRemove?: () => void;
}) {
  const t = useTranslations("chip");

  return (
    <span className="bg-secondary-subtle text-secondary text-body-s inline-flex min-h-7 items-center gap-1 rounded-full px-3 py-1 font-medium">
      {label}
      {onRemove && (
        // 44 px touch target; the negative margins keep the chip compact.
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("remove", { item: label })}
          className="-my-2 -mr-3 flex size-11 shrink-0 items-center justify-center rounded-full"
        >
          <IconX className="size-4" />
        </button>
      )}
    </span>
  );
}
