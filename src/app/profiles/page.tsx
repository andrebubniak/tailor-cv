import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";

import { ProfilesOverview } from "@/components/profiles/profiles-overview";
import { list } from "@/server/db/profiles";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("profiles");
  return { title: `${t("title")} · TailorCV` };
}

export default async function ProfilesPage() {
  // Rendered per request: the list comes from the database and "updated
  // X ago" is relative to the request time.
  await connection();
  const profiles = await list();

  return <ProfilesOverview profiles={profiles} now={new Date()} />;
}
