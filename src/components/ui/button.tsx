import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary",
  secondary:
    "border border-secondary bg-surface text-secondary hover:bg-secondary-subtle",
  ghost: "text-primary hover:bg-primary-subtle",
  danger: "bg-danger text-on-primary",
};

/** The look of a Button, for the rare control that cannot be one. */
export function buttonClasses(variant: ButtonVariant = "primary") {
  // min-h-11: 44 px touch target. The focus ring comes from globals.css.
  return cn(
    "text-body inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-semibold",
    "disabled:cursor-not-allowed disabled:opacity-60",
    VARIANTS[variant],
  );
}

type Common = {
  variant?: ButtonVariant;
  className?: string;
  children: ReactNode;
};

type AsButton = Common &
  Omit<ComponentProps<"button">, keyof Common> & { href?: undefined };

type AsLink = Common &
  Omit<ComponentProps<typeof Link>, keyof Common | "href"> & {
    href: string;
  };

/** A button, or an internal link that looks like one when `href` is set. */
export function Button(props: AsButton | AsLink) {
  if (props.href !== undefined) {
    const { variant, className, ...rest } = props;
    return <Link {...rest} className={cn(buttonClasses(variant), className)} />;
  }
  const { variant, className, type = "button", ...rest } = props;
  return (
    <button
      {...rest}
      type={type}
      className={cn(buttonClasses(variant), className)}
    />
  );
}
