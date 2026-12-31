import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

import { LOCALE_COOKIE, resolveLocale } from "./locale";

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const locale = resolveLocale(
    cookieStore.get(LOCALE_COOKIE)?.value,
    headerStore.get("accept-language"),
  );

  return {
    locale,
    // The app runs on the user's own machine, so the server's zone is the
    // user's. Set here, it reaches the browser through NextIntlClientProvider
    // and both sides format dates the same way.
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
