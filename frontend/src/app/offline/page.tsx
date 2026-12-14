import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function OfflinePage() {
  const t = await getTranslations("pwa");

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <div className="space-y-4 rounded-3xl border border-border bg-surface p-8 text-center shadow-sm">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">{t("offlineTitle")}</h1>
        <p className="text-sm leading-relaxed text-ink-muted">{t("offlineBody")}</p>
        <Link
          href="/trips"
          className="tap-target inline-flex items-center justify-center rounded-full bg-brand px-6 py-2.5 text-sm font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover"
        >
          {t("viewSavedTrips")}
        </Link>
      </div>
    </main>
  );
}
