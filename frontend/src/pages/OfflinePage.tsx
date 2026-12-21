import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useTranslations } from "@/i18n/I18nProvider";

export function OfflinePage() {
  const t = useTranslations("pwa");

  useEffect(() => {
    document.title = `${t("offlineTitle")} · Gantavya`;
  }, [t]);

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <div className="space-y-4 rounded-3xl border border-border bg-surface p-8 text-center shadow-sm">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">{t("offlineTitle")}</h1>
        <p className="text-sm leading-relaxed text-ink-muted">{t("offlineBody")}</p>
        <Link
          to="/trips"
          className="tap-target inline-flex items-center justify-center rounded-full bg-brand px-6 py-2.5 text-sm font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover"
        >
          {t("viewSavedTrips")}
        </Link>
      </div>
    </main>
  );
}
