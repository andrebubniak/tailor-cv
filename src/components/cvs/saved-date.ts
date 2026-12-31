import { useFormatter } from "next-intl";

const MONTH_DAY = { month: "short", day: "numeric" } as const;

/**
 * When a CV was saved, in the UI locale: "Oct 30" / "30 de out.", with the
 * year added when it is not the year of `now`. Both years are read in the
 * configured time zone, so a date near New Year is not misread.
 */
export function useSavedDate() {
  const format = useFormatter();
  const year = (date: Date) => format.dateTime(date, { year: "numeric" });
  return (date: Date, now: Date) =>
    format.dateTime(
      date,
      year(date) === year(now) ? MONTH_DAY : { ...MONTH_DAY, year: "numeric" },
    );
}
