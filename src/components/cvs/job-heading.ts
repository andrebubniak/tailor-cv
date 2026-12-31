import { useTranslations } from "next-intl";

import type { Job } from "@/core/schemas/ai";

// No "use client": My CVs cards render on the server and use this too.

const stated = (value: string | null): value is string =>
  value !== null && value.trim() !== "";

/** "Title · Company", and the "not stated" words for what the job lacks. */
export function useJobText() {
  const t = useTranslations("results");
  const company = ({ company }: Pick<Job, "company">) =>
    stated(company) ? company : t("companyNotStated");
  return {
    heading: (job: Pick<Job, "title" | "company">) =>
      t("heading", { title: job.title, company: company(job) }),
    company,
    location: ({ location }: Pick<Job, "location">) =>
      stated(location) ? location : t("locationNotStated"),
  };
}
