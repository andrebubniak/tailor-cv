import type { ReactNode } from "react";

import { IconPlus } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { fieldId } from "./form-state";

/** A titled part of the review form. The heading is a target for errors. */
export function FormSection({
  path,
  title,
  children,
}: {
  /** Field path the section stands for, e.g. "content.experience". */
  path: string;
  title: string;
  children: ReactNode;
}) {
  const headingId = `${fieldId(path)}-heading`;
  return (
    <Card as="section" className="flex flex-col gap-4">
      <h2 id={headingId} tabIndex={-1} className="text-title-m text-ink">
        {title}
      </h2>
      {children}
    </Card>
  );
}

/** "+ Add …" under a list of items. */
export function AddButton({
  id,
  label,
  disabled,
  onClick,
}: {
  id: string;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      id={id}
      variant="ghost"
      className="self-start"
      disabled={disabled}
      onClick={onClick}
    >
      <IconPlus className="size-5" />
      {label}
    </Button>
  );
}
