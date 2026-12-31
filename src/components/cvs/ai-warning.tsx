import { useTranslations } from "next-intl";

import { IconAlert } from "@/components/icons";

/** The one-line reminder above every CV preview (see README). */
export function AiWarning() {
  const t = useTranslations("results");
  return (
    <p className="bg-warning-subtle text-body text-warning flex gap-2 rounded-lg p-3">
      <IconAlert className="mt-0.5 size-5 shrink-0" />
      {t("aiWarning")}
    </p>
  );
}
