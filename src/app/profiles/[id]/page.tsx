import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { z } from "zod";

import { EditProfile } from "@/components/profiles/edit-profile";
import { get } from "@/server/db/profiles";

type EditProfilePageProps = { params: Promise<{ id: string }> };

/** The saved profile, or notFound() for an unknown id or one not a UUID. */
const loadProfile = cache(async (id: string) => {
  const profile = z.uuid().safeParse(id).success ? await get(id) : null;
  if (profile === null) notFound();
  return profile;
});

export async function generateMetadata({
  params,
}: EditProfilePageProps): Promise<Metadata> {
  const { name } = await loadProfile((await params).id);
  const t = await getTranslations("editProfile");
  return { title: t("metaTitle", { name }) };
}

export default async function EditProfilePage({
  params,
}: EditProfilePageProps) {
  const { id, name, tagline, content } = await loadProfile((await params).id);
  return <EditProfile profile={{ id, name, tagline, content }} />;
}
