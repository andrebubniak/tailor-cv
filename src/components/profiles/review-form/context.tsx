"use client";

import { createContext, useContext } from "react";

import type { FieldErrors } from "@/core/profile-form";

export type ReviewFormContextValue = {
  errors: FieldErrors;
  /** The translated error of a field path, if it has one. */
  errorFor: (path: string) => string | undefined;
  /** Forgets the errors at or under these paths, once what they named changed. */
  clearErrors: (prefix: string) => void;
  /** Moves focus to the element with this id after the next render. */
  focusLater: (id: string) => void;
  isExpanded: (key: string) => boolean;
  setExpanded: (key: string, expanded: boolean) => void;
};

export const ReviewFormContext = createContext<ReviewFormContextValue | null>(
  null,
);

export function useReviewForm(): ReviewFormContextValue {
  const value = useContext(ReviewFormContext);
  if (value === null) throw new Error("Used outside the review form");
  return value;
}
