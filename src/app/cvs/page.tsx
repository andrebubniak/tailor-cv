import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";

import { CvsOverview } from "@/components/cvs/cvs-overview";
import { list } from "@/server/db/cvs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("myCvs");
  return { title: t("title") };
}

export default async function CvsPage() {
  // Rendered per request: the list comes from the database, newest first,
  // and whether a date shows its year depends on the request time.
  await connection();
  const cvs = await list();

  return <CvsOverview cvs={cvs} now={new Date()} />;
}
