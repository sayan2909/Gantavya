import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { TierBadge } from "@/components/TierBadge";
import { useTranslations } from "@/i18n/I18nProvider";
import { getCoverage, type Confidence } from "@/lib/api";

export function AboutPage() {
  const t = useTranslations("aboutPage");
  const tHome = useTranslations("home");

  useEffect(() => {
    document.title = `${t("title")} · Gantavya`;
  }, [t]);

  const { data: coverage } = useQuery({
    queryKey: ["coverage-summary"],
    queryFn: () => getCoverage(),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const stats = [
    { label: tHome("statStops"), value: coverage ? String(coverage.stops_count) : "—" },
    { label: tHome("statLegs"), value: coverage ? String(coverage.legs_count) : "—" },
    { label: tHome("statReports"), value: coverage ? String(coverage.fare_observations_count) : "—" },
    { label: tHome("statRoutes"), value: coverage ? String(coverage.route_pages_count) : "—" },
  ];

  const steps = [
    { num: "01", title: t("step1Title"), body: t("step1Body") },
    { num: "02", title: t("step2Title"), body: t("step2Body") },
    { num: "03", title: t("step3Title"), body: t("step3Body") },
  ];

  const tiers: Array<{ tier: 1 | 2 | 3; desc: string }> = [
    { tier: 1, desc: t("tier1Desc") },
    { tier: 2, desc: t("tier2Desc") },
    { tier: 3, desc: t("tier3Desc") },
  ];

  const confidences: Array<{ level: Confidence; reports: number; desc: string }> = [
    { level: "official", reports: coverage?.confidence_mix.official ?? 0, desc: t("confOfficialDesc") },
    { level: "strong", reports: coverage?.confidence_mix.strong ?? 0, desc: t("confStrongDesc") },
    { level: "good", reports: coverage?.confidence_mix.good ?? 0, desc: t("confGoodDesc") },
    { level: "early", reports: coverage?.confidence_mix.early ?? 0, desc: t("confEarlyDesc") },
    { level: "unverified", reports: coverage?.confidence_mix.unverified ?? 0, desc: t("confUnverifiedDesc") },
  ];

  const features = [
    {
      title: t("feat1Title"),
      body: t("feat1Body"),
      iconBg: "bg-stone-200 text-zinc-900",
      icon: (
        <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18" />
        </svg>
      ),
    },
    {
      title: t("feat2Title"),
      body: t("feat2Body"),
      iconBg: "bg-amber-100/90 text-amber-900",
      icon: (
        <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      title: t("feat3Title"),
      body: t("feat3Body"),
      iconBg: "bg-emerald-100 text-emerald-800",
      icon: (
        <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      title: t("feat4Title"),
      body: t("feat4Body"),
      iconBg: "bg-orange-100 text-orange-900",
      icon: (
        <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ),
    },
  ];

  return (
    <main className="mx-auto w-full space-y-10 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      {/* Hero Banner */}
      <header className="page-enter relative overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-10 lg:p-12">
        <img
          src="/images/kolkata-heritage-warm.jpg"
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim absolute inset-0" />
        <div className="relative z-10 max-w-3xl space-y-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#8a6536]">
            {t("eyebrow")}
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-5xl [text-wrap:balance]">
            {t("title")}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-zinc-700 sm:text-base [text-wrap:pretty]">
            {t("intro")}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              to="/search"
              className="tap-target inline-flex items-center gap-2 rounded-full bg-zinc-900 px-6 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-zinc-800"
            >
              <span>{tHome("openSearchCta")}</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              to="/contribute"
              className="tap-target inline-flex items-center gap-2 rounded-full border border-stone-300 bg-white/85 px-6 py-2.5 text-sm font-bold text-zinc-900 shadow-sm backdrop-blur-sm transition hover:bg-white"
            >
              <span>{tHome("ctaContribute")}</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Live Coverage Metrics */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((stat, idx) => (
          <div
            key={stat.label}
            className={`editorial-card page-enter stagger-${idx + 1} rounded-[24px] border border-white/80 bg-white/95 p-6 shadow-sm`}
          >
            <p className="text-3xl font-extrabold tabular-nums text-zinc-900 sm:text-4xl">
              {stat.value}
            </p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-[#8a6536]">
              {stat.label}
            </p>
          </div>
        ))}
      </section>

      {/* Problem & Mission Editorial Split */}
      <section className="grid grid-cols-1 gap-6 overflow-hidden rounded-[28px] border border-white/80 bg-white shadow-sm lg:grid-cols-12">
        <div className="relative min-h-[280px] overflow-hidden bg-stone-200 lg:col-span-5">
          <img
            src="/images/kolkata-ferry-warm.jpg"
            alt=""
            width={800}
            height={640}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 hover:scale-105"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-zinc-950/45 via-transparent to-transparent"
          />
        </div>
        <div className="flex flex-col justify-center space-y-4 p-7 sm:p-10 lg:col-span-7">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
            {t("problemEyebrow")}
          </p>
          <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            {t("problemTitle")}
          </h2>
          <p className="text-sm leading-relaxed text-zinc-600 sm:text-base">{t("problemBody")}</p>
          <p className="rounded-2xl border border-stone-200/80 bg-[#f6f3ee] p-4 text-sm font-medium leading-relaxed text-zinc-800">
            {t("missionBody")}
          </p>
        </div>
      </section>

      {/* How Estimates Work */}
      <section className="space-y-6">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
            {t("howEyebrow")}
          </p>
          <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            {t("howTitle")}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {steps.map((step) => (
            <article
              key={step.num}
              className="editorial-card space-y-3 rounded-[24px] border border-stone-200/80 bg-white p-6 shadow-sm"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-zinc-900 text-xs font-extrabold tabular-nums text-white">
                {step.num}
              </span>
              <h3 className="text-base font-extrabold text-zinc-900">{step.title}</h3>
              <p className="text-sm leading-relaxed text-zinc-600">{step.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Tiers & Confidence Ratings */}
      <section className="space-y-6">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
            {t("trustEyebrow")}
          </p>
          <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            {t("trustTitle")}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 rounded-[24px] border border-stone-200/80 bg-white p-6 shadow-sm lg:col-span-5">
            <div>
              <h3 className="text-base font-extrabold text-zinc-900">{t("tiersHeading")}</h3>
              <p className="mt-1 text-xs text-zinc-600">{t("tiersDesc")}</p>
            </div>
            <ul className="space-y-3">
              {tiers.map((item) => (
                <li
                  key={item.tier}
                  className="space-y-1.5 rounded-2xl border border-stone-200/70 bg-[#f6f3ee] p-4"
                >
                  <TierBadge tier={item.tier} />
                  <p className="text-xs leading-relaxed text-zinc-700">{item.desc}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-4 rounded-[24px] border border-stone-200/80 bg-white p-6 shadow-sm lg:col-span-7">
            <div>
              <h3 className="text-base font-extrabold text-zinc-900">{t("confidenceHeading")}</h3>
              <p className="mt-1 text-xs text-zinc-600">{t("confidenceDesc")}</p>
            </div>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {confidences.map((item) => (
                <li
                  key={item.level}
                  className="space-y-2 rounded-2xl border border-stone-200/70 bg-[#f6f3ee] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <ConfidenceBadge
                      confidence={item.level}
                      nReports={item.reports}
                      showReportCount={false}
                    />
                    {coverage ? (
                      <span className="text-[11px] font-bold tabular-nums text-zinc-500">
                        {item.reports} {tHome("statLegs")}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-700">{item.desc}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Everyday Features */}
      <section className="space-y-6">
        <div className="space-y-1 text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
            {t("featuresEyebrow")}
          </p>
          <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            {t("featuresTitle")}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((feat) => (
            <article
              key={feat.title}
              className="editorial-card rounded-[24px] border border-stone-200/80 bg-white p-6 text-center shadow-sm"
            >
              <div
                className={`mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl ${feat.iconBg}`}
              >
                {feat.icon}
              </div>
              <h3 className="mt-4 text-base font-extrabold text-zinc-900">{feat.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">{feat.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Credits & Disclaimer */}
      <div className="grid gap-5 md:grid-cols-2">
        <section className="editorial-card overflow-hidden rounded-[24px] border border-stone-200/80 bg-white shadow-sm">
          <div className="aspect-[16/9] w-full overflow-hidden bg-stone-200">
            <img
              src="/images/hero-kolkata-scenic.jpg"
              alt=""
              width={640}
              height={360}
              loading="lazy"
              className="h-full w-full object-cover transition duration-500 hover:scale-105"
            />
          </div>
          <div className="space-y-2 p-6">
            <h2 className="text-base font-extrabold text-zinc-900">{t("creditsTitle")}</h2>
            <p className="text-sm leading-relaxed text-zinc-600">{t("creditsBody")}</p>
          </div>
        </section>

        <section className="editorial-card overflow-hidden rounded-[24px] border border-stone-200/80 bg-[#f6f3ee] shadow-sm">
          <div className="aspect-[16/9] w-full overflow-hidden bg-stone-200">
            <img
              src="/images/banner-commute-photo.jpg"
              alt=""
              width={640}
              height={360}
              loading="lazy"
              className="h-full w-full object-cover transition duration-500 hover:scale-105"
            />
          </div>
          <div className="space-y-2 p-6">
            <h2 className="text-base font-extrabold text-zinc-900">{t("disclaimerTitle")}</h2>
            <p className="text-sm leading-relaxed text-zinc-600">{t("disclaimerBody")}</p>
          </div>
        </section>
      </div>

      {/* Bottom Action Band */}
      <section className="relative overflow-hidden rounded-[28px] bg-zinc-900 p-8 text-white shadow-xl sm:p-10">
        <img
          src="/images/kolkata-metro-warm.jpg"
          alt=""
          width={1200}
          height={480}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover opacity-20"
        />
        <div className="relative z-10 flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div className="max-w-xl space-y-2">
            <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {t("ctaTitle")}
            </h2>
            <p className="text-sm leading-relaxed text-zinc-300">{t("ctaSubtitle")}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/contribute"
              className="tap-target inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-bold text-zinc-900 shadow-md transition hover:bg-stone-100"
            >
              <span>{tHome("ctaContribute")}</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              to="/help"
              className="tap-target inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-6 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
            >
              <span>{t("helpLink")}</span>
            </Link>
            <Link
              to="/privacy"
              className="tap-target inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-white/10 hover:text-white"
            >
              <span>{t("privacyLink")}</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
