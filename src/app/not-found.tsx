import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notFound");
  return { title: t("title") };
}

/** Unknown URLs and notFound(): inside the app shell, in the UI language. */
export default function NotFound() {
  const t = useTranslations("notFound");

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-12 md:py-10">
      <Card className="flex flex-col items-start gap-3">
        <h1 className="text-title-xl text-ink">{t("title")}</h1>
        <p className="text-body text-ink-muted">{t("text")}</p>
        <Button href="/profiles" variant="secondary">
          {t("back")}
        </Button>
      </Card>
    </div>
  );
}
