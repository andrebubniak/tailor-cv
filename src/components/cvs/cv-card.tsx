import Link from "next/link";
import { useTranslations } from "next-intl";

import { AtsBadge } from "@/components/ui/ats-badge";
import { Card } from "@/components/ui/card";
import type { CvSummary } from "@/server/db/cvs";

import { useJobText } from "./job-heading";
import { useSavedDate } from "./saved-date";

/** A grid item: the whole card is one link to the saved CV. */
export function CvCard({
  cv,
  now,
}: {
  cv: CvSummary;
  /** The reference time for whether a date needs its year. */
  now: Date;
}) {
  const t = useTranslations("myCvs");
  const jobText = useJobText();
  const savedDate = useSavedDate();

  return (
    <li className="min-w-0">
      <Link href={`/cvs/${cv.id}`} className="block h-full rounded-xl">
        <Card className="flex h-full flex-col items-start gap-3">
          <AtsBadge score={cv.atsScore} />
          <div className="min-w-0 self-stretch">
            {/* Long one-word titles wrap instead of overflowing a narrow card. */}
            <h2 className="text-title-s text-ink wrap-anywhere">
              {cv.jobTitle}
            </h2>
            <p className="text-body-s text-ink-muted mt-1 wrap-anywhere">
              {t("jobMeta", {
                company: jobText.company(cv),
                location: jobText.location(cv),
              })}
            </p>
          </div>
          <p className="border-divider text-caption text-ink-muted mt-auto self-stretch border-t pt-3 wrap-anywhere">
            {t("profileMeta", {
              profile: cv.profileName,
              date: savedDate(cv.createdAt, now),
            })}
          </p>
        </Card>
      </Link>
    </li>
  );
}
