import { useEffect } from "react";
import { useTranslations } from "@/i18n/I18nProvider";

export function TermsPage() {
  const t = useTranslations("auth");

  useEffect(() => {
    document.title = "Terms of Use · Gantavya";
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
        <h1 className="relative z-10 text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
          {t("termsTitle")}
        </h1>
      </header>

      <section className="space-y-2 rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="text-base font-bold text-ink">{t("termsContribTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("termsContribBody")}</p>
      </section>

      <section className="space-y-2 rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="text-base font-bold text-ink">{t("termsAccuracyTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("termsAccuracyBody")}</p>
      </section>
    </main>
  );
}
