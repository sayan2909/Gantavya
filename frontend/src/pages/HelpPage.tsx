import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useTranslations } from "@/i18n/I18nProvider";

export function HelpPage() {
  const t = useTranslations("helpPage");

  useEffect(() => {
    document.title = "Help & FAQ · Gantavya";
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
        <div aria-hidden="true" className="editorial-hero-scrim absolute inset-0" />
        <h1 className="relative z-10 text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">
          {t("title")}
        </h1>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <article className="editorial-card space-y-3 rounded-[24px] border border-stone-200/80 bg-white p-6 shadow-sm">
          <span className="text-xs font-extrabold tracking-[0.2em] text-[#8a6536]">01</span>
          <h2 className="text-base font-extrabold text-zinc-900">{t("q1")}</h2>
          <p className="text-sm leading-relaxed text-zinc-600">{t("a1")}</p>
        </article>
        <article className="editorial-card space-y-3 rounded-[24px] border border-stone-200/80 bg-white p-6 shadow-sm">
          <span className="text-xs font-extrabold tracking-[0.2em] text-[#8a6536]">02</span>
          <h2 className="text-base font-extrabold text-zinc-900">{t("q2")}</h2>
          <p className="text-sm leading-relaxed text-zinc-600">{t("a2")}</p>
        </article>
        <article className="editorial-card overflow-hidden rounded-[24px] border border-stone-200/80 bg-zinc-900 text-white shadow-lg">
          <div className="relative aspect-[16/7] w-full overflow-hidden">
            <img
              src="/images/corridor-howrah-photo.jpg"
              alt=""
              width={640}
              height={280}
              loading="lazy"
              className="h-full w-full object-cover opacity-80"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-zinc-900 via-zinc-900/40 to-transparent"
            />
          </div>
          <div className="space-y-3 p-6 pt-3">
            <span className="text-xs font-extrabold tracking-[0.2em] text-stone-300">03</span>
            <h2 className="text-base font-extrabold text-white">{t("q3")}</h2>
            <p className="text-sm leading-relaxed text-zinc-300">{t("a3")}</p>
            <Link
              to="/contribute"
              className="tap-target inline-flex items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-bold text-zinc-900 shadow-sm transition hover:bg-stone-100"
            >
              <span>{t("reportLink")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </article>
      </div>
    </main>
  );
}
