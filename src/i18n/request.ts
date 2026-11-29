import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { LOCALE_COOKIE, toLocale } from "@/lib/i18n/config";
import { MESSAGES } from "@/lib/i18n/translator";

// No locale in the URL: the locale comes from the NEXT_LOCALE cookie (default "ml").
export default getRequestConfig(async () => {
  const store = await cookies();
  const locale = toLocale(store.get(LOCALE_COOKIE)?.value);
  return {
    locale,
    messages: MESSAGES[locale],
    timeZone: "Asia/Kolkata",
  };
});
