"use client";

import { useFormatter, useTranslations } from "next-intl";

import { IconAlert } from "@/components/icons";

import { fieldId, type DateParts } from "./form-state";

const CONTROL =
  "border-border bg-surface text-body text-ink min-h-11 w-full rounded-lg border px-3 aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-60";

/** Month names in the UI language, January first. */
function useMonthNames(): string[] {
  const format = useFormatter();
  return Array.from({ length: 12 }, (_, month) =>
    format.dateTime(new Date(Date.UTC(2000, month, 1)), {
      month: "long",
      timeZone: "UTC",
    }),
  );
}

type DateFieldProps = {
  legend: string;
  /** Field path of the date, e.g. "content.experience.0.start". */
  path: string;
  value: DateParts;
  onChange: (value: DateParts) => void;
  error?: string;
  disabled?: boolean;
};

/**
 * A month <select> and a numeric year input. Both empty means the date is
 * unknown, which is allowed: a CV may not state it.
 */
export function DateField({
  legend,
  path,
  value,
  onChange,
  error,
  disabled = false,
}: DateFieldProps) {
  const t = useTranslations("profileForm.dates");
  const months = useMonthNames();
  const monthId = fieldId(path);
  const yearId = `${monthId}-year`;
  const hintId = `${monthId}-hint`;
  const errorId = `${monthId}-error`;
  const describedBy = [hintId, error && errorId].filter(Boolean).join(" ");
  const invalid = error ? true : undefined;

  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="text-label text-ink mb-1.5">{legend}</legend>
      <div className="grid grid-cols-[3fr_2fr] gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={monthId} className="text-body-s text-ink-muted">
            {t("month")}
          </label>
          <select
            id={monthId}
            value={value.month}
            disabled={disabled}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            onChange={(event) =>
              onChange({ ...value, month: event.target.value })
            }
            className={CONTROL}
          >
            <option value="">{t("noMonth")}</option>
            {months.map((name, index) => {
              const month = String(index + 1).padStart(2, "0");
              return (
                <option key={month} value={month}>
                  {name}
                </option>
              );
            })}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={yearId} className="text-body-s text-ink-muted">
            {t("year")}
          </label>
          <input
            id={yearId}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={value.year}
            disabled={disabled}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            onChange={(event) =>
              onChange({ ...value, year: event.target.value })
            }
            className={CONTROL}
          />
        </div>
      </div>
      <p id={hintId} className="text-body-s text-ink-muted">
        {t("unknownHint")}
      </p>
      {error && (
        <p id={errorId} className="text-body-s text-danger flex gap-1.5">
          <IconAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </fieldset>
  );
}
