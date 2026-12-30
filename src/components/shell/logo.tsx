import Link from "next/link";
import { useTranslations } from "next-intl";

export function Logo({ onPrimary = false }: { onPrimary?: boolean }) {
  const t = useTranslations("common");

  return (
    <Link
      href="/profiles"
      aria-label={t("home")}
      className="font-logo text-title-l font-bold italic"
    >
      <span className={onPrimary ? "text-on-primary" : "text-ink"}>Tailor</span>
      <span className={onPrimary ? "text-on-primary" : "text-primary"}>CV</span>
    </Link>
  );
}
