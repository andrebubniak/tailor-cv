import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/cn";
import type { ProfileSummary } from "@/server/db/profiles";

// 2 tags on phones, 3 from `md` up.
const TAG_COUNT = 3;

/** A grid item: the whole card is one link to the profile's edit page. */
export function ProfileCard({
  profile,
  now,
}: {
  profile: ProfileSummary;
  /** The reference time for "updated X ago", so it is the same across cards. */
  now: Date;
}) {
  const t = useTranslations("profiles");
  const format = useFormatter();
  const tags = profile.skillNames.slice(0, TAG_COUNT);

  return (
    <li className="min-w-0">
      <Link
        href={`/profiles/${profile.id}`}
        className="block h-full rounded-xl"
      >
        <Card className="flex h-full flex-col gap-3">
          <div className="min-w-0">
            <h2 className="text-title-s text-ink break-words">
              {profile.name}
            </h2>
            {profile.tagline && (
              <p className="text-body-s text-ink-muted mt-1 break-words">
                {profile.tagline}
              </p>
            )}
          </div>
          {tags.length > 0 && (
            <ul aria-label={t("skillsLabel")} className="flex flex-wrap gap-2">
              {tags.map((name, index) => (
                <li
                  key={`${index}-${name}`}
                  className={cn(
                    // Long one-word skills wrap instead of overflowing a narrow card.
                    "max-w-full wrap-anywhere",
                    index === 2 ? "hidden md:inline-flex" : "inline-flex",
                  )}
                >
                  <Chip label={name} />
                </li>
              ))}
            </ul>
          )}
          <p className="border-divider text-caption text-ink-muted mt-auto border-t pt-3">
            {t("meta", {
              skills: t("skills", { count: profile.skillCount }),
              updated: t("updated", {
                time: format.relativeTime(profile.updatedAt, now),
              }),
            })}
          </p>
        </Card>
      </Link>
    </li>
  );
}
