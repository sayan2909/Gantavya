import { useEffect } from "react";
import { useTranslations } from "@/i18n/I18nProvider";

export function PrivacyPage() {
  const t = useTranslations("auth");

  useEffect(() => {
    document.title = "Privacy Policy · Gantavya";
  }, []);

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="page-enter relative overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-10">
        <img
          src="/images/kolkata-heritage-warm.jpg"
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim-strong absolute inset-0" />
        <div className="relative z-10 space-y-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            {t("privacyTitle")}
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-zinc-700">{t("privacyIntro")}</p>
        </div>
      </header>

      <section className="space-y-2 rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="text-base font-bold text-ink">{t("privacyDataTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("privacyDataBody")}</p>
      </section>

      <section className="space-y-2 rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="text-base font-bold text-ink">{t("privacyDeleteTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("privacyDeleteBody")}</p>
      </section>
    </main>
  );
}
