import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { z } from "zod";

import { CvDetail } from "@/components/cvs/cv-detail";
import { get } from "@/server/db/cvs";

type CvDetailPageProps = { params: Promise<{ id: string }> };

/** The saved CV, or notFound() for an unknown id or one not a UUID. */
const loadCv = cache(async (id: string) => {
  const cv = z.uuid().safeParse(id).success ? await get(id) : null;
  if (cv === null) notFound();
  return cv;
});

export async function generateMetadata({
  params,
}: CvDetailPageProps): Promise<Metadata> {
  const { jobTitle } = await loadCv((await params).id);
  return { title: jobTitle };
}

export default async function CvDetailPage({ params }: CvDetailPageProps) {
  // Rendered per request: whether "Created <date>" shows its year depends on
  // the request time.
  await connection();
  // From the snapshot alone: its profile may have been edited or deleted.
  const { id, snapshot, createdAt } = await loadCv((await params).id);
  return (
    <CvDetail
      cvId={id}
      snapshot={snapshot}
      createdAt={createdAt}
      now={new Date()}
    />
  );
}
