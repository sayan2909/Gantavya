import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

export type AppLocale = "en" | "bn";

export default getRequestConfig(async () => {
  const cookieStore = cookies();
  const raw = cookieStore.get("NEXT_LOCALE")?.value;
  const locale: AppLocale = raw === "bn" ? "bn" : "en";

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
