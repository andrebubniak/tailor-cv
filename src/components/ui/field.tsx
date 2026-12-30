import { useId, type ComponentPropsWithoutRef, type ReactNode } from "react";

import { IconAlert } from "@/components/icons";
import { cn } from "@/lib/cn";

type FieldProps = {
  label: string;
  hint?: string;
  /** Shown with an icon and linked to the control through aria-describedby. */
  error?: string;
};

type ControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  className: string;
};

// text-body: 16 px, so mobile browsers do not zoom in on focus.
const CONTROL =
  "border-border bg-surface text-body text-ink w-full rounded-lg border px-3 aria-invalid:border-danger";

function Field({
  label,
  hint,
  error,
  id: givenId,
  describedBy,
  className,
  children,
}: FieldProps & {
  id: string | undefined;
  describedBy: string | undefined;
  className: string;
  children: (control: ControlProps) => ReactNode;
}) {
  const generated = useId();
  const id = givenId ?? generated;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const ids = [describedBy, hint && hintId, error && errorId].filter(Boolean);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-label text-ink">
        {label}
      </label>
      {children({
        id,
        "aria-describedby": ids.length > 0 ? ids.join(" ") : undefined,
        "aria-invalid": error ? true : undefined,
        className,
      })}
      {hint && (
        <p id={hintId} className="text-body-s text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-body-s text-danger flex gap-1.5">
          <IconAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({
  label,
  hint,
  error,
  id,
  className,
  "aria-describedby": describedBy,
  ...props
}: FieldProps & ComponentPropsWithoutRef<"input">) {
  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      id={id}
      describedBy={describedBy}
      className={cn(CONTROL, "min-h-11", className)}
    >
      {(control) => <input {...props} {...control} />}
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  error,
  id,
  className,
  "aria-describedby": describedBy,
  ...props
}: FieldProps & ComponentPropsWithoutRef<"textarea">) {
  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      id={id}
      describedBy={describedBy}
      className={cn(CONTROL, "min-h-32 py-2.5", className)}
    >
      {(control) => <textarea {...props} {...control} />}
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  error,
  id,
  className,
  "aria-describedby": describedBy,
  ...props
}: FieldProps & ComponentPropsWithoutRef<"select">) {
  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      id={id}
      describedBy={describedBy}
      className={cn(CONTROL, "min-h-11", className)}
    >
      {(control) => <select {...props} {...control} />}
    </Field>
  );
}
