import { useTranslations } from "next-intl";

import type { ProfileSummary } from "@/server/db/profiles";

import { NewProfileCard } from "./new-profile-card";
import { ProfileCard } from "./profile-card";

/**
 * The Profiles screen without data access: title, count and the grid.
 * With no profiles, the grid holds only the New profile card.
 */
export function ProfilesOverview({
  profiles,
  now,
}: {
  profiles: ProfileSummary[];
  now: Date;
}) {
  const t = useTranslations("profiles");

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-12 md:py-10">
      <div>
        <h1 className="text-title-xl text-ink">{t("title")}</h1>
        <p className="text-body text-ink-muted mt-1">
          {t("subtitle", { count: profiles.length })}
        </p>
      </div>
      <ul
        aria-label={t("title")}
        className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-5"
      >
        <NewProfileCard />
        {profiles.map((profile) => (
          <ProfileCard key={profile.id} profile={profile} now={now} />
        ))}
      </ul>
    </div>
  );
}
