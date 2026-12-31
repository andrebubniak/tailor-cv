import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";

import { NewCv, type NewCvProfile } from "@/components/cvs/new-cv";
import * as profiles from "@/server/db/profiles";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("newCv");
  return { title: t("title") };
}

export default async function NewCvPage() {
  // Rendered per request: the profiles come from the database.
  await connection();
  const summaries = await profiles.list();
  // The full content too: the results preview renders the CV from it.
  const stored = await Promise.all(summaries.map(({ id }) => profiles.get(id)));
  const options: NewCvProfile[] = stored.flatMap((profile) =>
    profile === null
      ? []
      : [
          {
            id: profile.id,
            name: profile.name,
            tagline: profile.tagline,
            content: profile.content,
          },
        ],
  );

  return <NewCv profiles={options} />;
}
