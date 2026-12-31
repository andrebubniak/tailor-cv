import { useTranslations } from "next-intl";

import { IconPlus } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { CvSummary } from "@/server/db/cvs";

import { CvCard } from "./cv-card";

/**
 * The My CVs screen without data access: title, count, New CV and the grid,
 * or an empty state when nothing is saved yet.
 */
export function CvsOverview({ cvs, now }: { cvs: CvSummary[]; now: Date }) {
  const t = useTranslations("myCvs");

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-12 md:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-title-xl text-ink">{t("title")}</h1>
          <p className="text-body text-ink-muted mt-1">
            {t("subtitle", { count: cvs.length })}
          </p>
        </div>
        <Button href="/cvs/new" className="self-start">
          <IconPlus className="size-5" />
          {t("newCv")}
        </Button>
      </div>
      {cvs.length === 0 ? (
        <Card className="flex flex-col items-start gap-3">
          <h2 className="text-title-m text-ink">{t("empty.title")}</h2>
          <p className="text-body text-ink-muted">{t("empty.text")}</p>
          <Button href="/cvs/new" variant="secondary">
            <IconPlus className="size-5" />
            {t("newCv")}
          </Button>
        </Card>
      ) : (
        <ul
          aria-label={t("title")}
          className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-5"
        >
          {cvs.map((cv) => (
            <CvCard key={cv.id} cv={cv} now={now} />
          ))}
        </ul>
      )}
    </div>
  );
}
