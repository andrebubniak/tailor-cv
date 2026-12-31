"use client";

import { useTranslations } from "next-intl";

import type { Job } from "@/core/schemas/ai";

const stated = (value: string | null): value is string =>
  value !== null && value.trim() !== "";

/** "Title · Company", and the "not stated" words for what the job lacks. */
export function useJobText() {
  const t = useTranslations("results");
  return {
    heading: (job: Job) =>
      t("heading", {
        title: job.title,
        company: stated(job.company) ? job.company : t("companyNotStated"),
      }),
    location: (job: Job) =>
      stated(job.location) ? job.location : t("locationNotStated"),
  };
}
