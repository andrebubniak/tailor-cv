import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

type CardProps = {
  as?: "div" | "section" | "article" | "li";
  className?: string;
  /** For a `section`: the id of its heading, which names the region. */
  "aria-labelledby"?: string;
  children: ReactNode;
};

/** A bordered surface. `border` rather than `divider`, as cards can be links. */
export function Card({
  as: Tag = "div",
  className,
  "aria-labelledby": labelledBy,
  children,
}: CardProps) {
  return (
    <Tag
      aria-labelledby={labelledBy}
      className={cn(
        "border-border bg-surface rounded-xl border p-4 md:p-6",
        className,
      )}
    >
      {children}
    </Tag>
  );
}
