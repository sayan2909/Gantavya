import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useTranslations } from "@/i18n/I18nProvider";

export function OfflinePage() {
  const t = useTranslations("pwa");

  useEffect(() => {
    document.title = `${t("offlineTitle")} · Gantavya`;
  }, [t]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="page-enter overflow-hidden rounded-[28px] border border-white/80 bg-white shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)]">
        <div className="relative h-44 w-full overflow-hidden bg-zinc-900">
          <img
            src="/images/kolkata-ferry-warm.jpg"
            alt=""
            width={960}
            height={420}
            className="hero-ambient-zoom h-full w-full object-cover opacity-85"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-zinc-950/60 via-transparent to-transparent"
          />
        </div>
        <div className="space-y-4 p-8 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">{t("offlineTitle")}</h1>
          <p className="text-sm leading-relaxed text-zinc-600">{t("offlineBody")}</p>
          <Link
            to="/trips"
            className="tap-target inline-flex items-center justify-center rounded-full bg-zinc-900 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-zinc-800"
          >
            {t("viewSavedTrips")}
          </Link>
        </div>
      </div>
    </main>
  );
}
