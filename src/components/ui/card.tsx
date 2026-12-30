import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

type CardProps = {
  as?: "div" | "section" | "article" | "li";
  className?: string;
  children: ReactNode;
};

/** A bordered surface. `border` rather than `divider`, as cards can be links. */
export function Card({ as: Tag = "div", className, children }: CardProps) {
  return (
    <Tag
      className={cn(
        "border-border bg-surface rounded-xl border p-4 md:p-6",
        className,
      )}
    >
      {children}
    </Tag>
  );
}
