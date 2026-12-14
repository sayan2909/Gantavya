import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function OfflinePage() {
  const t = await getTranslations("pwa");

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-8 text-center">
      <h1 className="text-2xl font-bold text-ink">{t("offlineTitle")}</h1>
      <p className="text-sm leading-relaxed text-ink-muted">{t("offlineBody")}</p>
      <Link
        href="/trips"
        className="tap-target inline-flex items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-brand-ink"
      >
        {t("viewSavedTrips")}
      </Link>
    </main>
  );
}
