import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ProfileWizard } from "@/components/profiles/profile-wizard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("newProfile");
  return { title: t("title") };
}

export default function NewProfilePage() {
  return <ProfileWizard />;
}
