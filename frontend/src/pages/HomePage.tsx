import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { TierBadge } from "@/components/TierBadge";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { getCoverage, getRoutePages, type Confidence } from "@/lib/api";
import { formatRupeeRangeLabel, pickCorridorImage } from "@/lib/format";

interface CorridorGuide {
  slug: string;
  image: string;
  title: string;
  desc: string;
  fare: string;
  badge: string;
  confidence: Confidence;
  nReports: number;
  tier: 1 | 2 | 3;
}

export function HomePage() {
  const locale = useLocale();
  const t = useTranslations("search");
  const tHome = useTranslations("home");
  const tModes = useTranslations("modes");

  const [featuredIndex, setFeaturedIndex] = useState(0);

  useEffect(() => {
    document.title = "Gantavya";
  }, []);

  const { data: coverage } = useQuery({
    queryKey: ["coverage-summary"],
    queryFn: () => getCoverage(),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const { data: routePagesData } = useQuery({
    queryKey: ["route-pages"],
    queryFn: () => getRoutePages(),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const popularCorridors: CorridorGuide[] = useMemo(() => {
    const pages = routePagesData?.route_pages ?? [];
    return pages.slice(0, 4).map((rp, idx) => {
      const title = locale === "bn" && rp.title_bn ? rp.title_bn : rp.title;
      const desc = locale === "bn" && rp.intro_bn ? rp.intro_bn : rp.intro ?? `${rp.from_name} → ${rp.to_name}`;
      const fareLabel = formatRupeeRangeLabel(rp.min_fare, rp.max_fare) ?? tHome("viewGuide");
      const confidence: Confidence = rp.confidence ?? "unverified";
      const nReports = rp.n_reports ?? 0;
      return {
        slug: rp.slug,
        image: pickCorridorImage(rp.slug, idx),
        title,
        desc,
        fare: fareLabel,
        badge: idx < 2 ? tHome("popularBadge") : tHome("searchBadge"),
        confidence,
        nReports,
        tier: 1 as const,
      };
    });
  }, [locale, routePagesData, tHome]);

  const totalFeatured = popularCorridors.length;
  const safeFeaturedIndex = totalFeatured > 0 ? featuredIndex % totalFeatured : 0;
  const activeFeatured = totalFeatured > 0 ? popularCorridors[safeFeaturedIndex] : null;

  function prevFeatured() {
    if (totalFeatured === 0) return;
    setFeaturedIndex((prev) => (prev - 1 + totalFeatured) % totalFeatured);
  }

  function nextFeatured() {
    if (totalFeatured === 0) return;
    setFeaturedIndex((prev) => (prev + 1) % totalFeatured);
  }

  const whyCards = [
    {
      title: tHome("trust1Title"),
      body: tHome("trust1Sub"),
      iconBg: "bg-amber-100/90 text-amber-900",
      icon: (
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ),
    },
    {
      title: tHome("trust2Title"),
      body: tHome("trust2Sub"),
      iconBg: "bg-stone-200 text-zinc-900",
      icon: (
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="12" cy="12" r="9" />
        </svg>
      ),
    },
    {
      title: tHome("trust3Title"),
      body: tHome("trust3Sub"),
      iconBg: "bg-emerald-100 text-emerald-800",
      icon: (
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18" />
        </svg>
      ),
    },
    {
      title: tHome("trust4Title"),
      body: tHome("trust4Sub"),
      iconBg: "bg-orange-100 text-orange-900",
      icon: (
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  const serviceCards = [
    {
      to: "/route/sealdah-to-sector-v",
      image: "/images/corridor-sectorv-photo.jpg",
      title: tHome("card1Title"),
      body: tHome("card1Body"),
    },
    {
      to: "/route/sealdah-to-howrah",
      image: "/images/corridor-esplanade-photo.jpg",
      title: tHome("card2Title"),
      body: tHome("card2Body"),
    },
    {
      to: "/route/howrah-to-esplanade",
      image: "/images/corridor-howrah-photo.jpg",
      title: tHome("card3Title"),
      body: tHome("card3Body"),
    },
  ];

  const modeLogos = [
    { label: tModes("metro"), image: "/images/kolkata-metro-warm.jpg" },
    { label: tModes("city_bus"), image: "/images/mode-city-bus.jpg" },
    { label: tModes("auto"), image: "/images/mode-auto.jpg" },
    { label: tModes("toto"), image: "/images/mode-toto.jpg" },
    { label: tModes("ferry"), image: "/images/kolkata-ferry-warm.jpg" },
    { label: tModes("yellow_taxi"), image: "/images/kolkata-heritage-warm.jpg" },
  ];

  const reviews = [
    {
      initials: "AC",
      name: tHome("quoteAuthor"),
      meta: tHome("quoteMeta"),
      text: tHome("quoteText"),
      tint: "bg-stone-200 text-zinc-900",
    },
    {
      initials: "SR",
      name: tHome("quote2Author"),
      meta: tHome("quote2Meta"),
      text: tHome("quote2Text"),
      tint: "bg-amber-100 text-amber-900",
    },
    {
      initials: "PS",
      name: tHome("quote3Author"),
      meta: tHome("quote3Meta"),
      text: tHome("quote3Text"),
      tint: "bg-emerald-100 text-emerald-900",
    },
  ];

  return (
    <main className="bg-[#efeae2] pb-16">
      {/* Framed Sunlit Editorial Bento Hero */}
      <section className="px-3 pb-4 pt-4 sm:px-5 lg:px-8">
        <div className="relative mx-auto flex min-h-[600px] w-full flex-col justify-between overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-4 shadow-[0_24px_64px_-24px_rgba(24,24,27,0.22)] sm:p-6 lg:min-h-[640px] lg:p-8">
          {/* Scenic Backdrop */}
          <img
            src="/images/hero-kolkata-scenic.jpg"
            alt=""
            width={1600}
            height={900}
            className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-right"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(105deg, rgba(246,243,238,0.97) 0%, rgba(246,243,238,0.9) 34%, rgba(246,243,238,0.48) 58%, rgba(246,243,238,0.12) 100%)",
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#dfd8ce]/70 via-[#dfd8ce]/20 to-transparent"
          />

          {/* Top Content Row: Main Editorial Copy + Right Vertical Pillars */}
          <div className="relative z-10 flex flex-1 items-start justify-between gap-6 pt-2 lg:pt-4">
            {/* Editorial Hero Copy & Dual CTA Pills */}
            <div className="max-w-lg space-y-4 pt-2 sm:pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-600">
                {tHome("eyebrow")}
              </p>
              <h1
                className="font-normal tracking-tight text-zinc-900 [text-wrap:balance]"
                style={{ fontSize: "clamp(2.35rem, 1.5rem + 2.8vw, 3.85rem)", lineHeight: 1.05 }}
              >
                <span className="block font-medium">{tHome("heroLine1")}</span>
                <span className="block">
                  <span className="font-medium">{tHome("heroLine2")} </span>
                  <span className="font-semibold text-[#8a6536]">{tHome("heroAccent")}</span>
                </span>
              </h1>
              <p className="max-w-sm text-sm leading-relaxed text-zinc-600 sm:text-base [text-wrap:pretty]">
                {t("subtitle")}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/search"
                  className="tap-target inline-flex items-center gap-2.5 rounded-full bg-zinc-900 px-6 py-3 text-sm font-semibold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-zinc-800"
                >
                  <span>{tHome("openSearchCta")}</span>
                  <span aria-hidden="true">→</span>
                </Link>

                <Link
                  to="/hubs"
                  className="tap-target inline-flex items-center gap-2.5 rounded-full border border-zinc-300/90 bg-white/75 px-5 py-2.5 text-sm font-semibold text-zinc-900 shadow-sm backdrop-blur-sm transition hover:bg-white"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-zinc-900 text-white">
                    <svg aria-hidden="true" className="h-3 w-3" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </span>
                  <span>{tHome("ctaHubs")}</span>
                </Link>
              </div>
            </div>

            {/* Top-Right Vertical Value Pillars */}
            <div className="hidden flex-col items-end gap-1 pt-2 text-right text-[10px] font-bold uppercase tracking-[0.22em] text-zinc-700/90 lg:flex">
              <span>{tHome("trust1Title")}</span>
              <span>{tHome("trust2Title")}</span>
              <span>{tHome("trust3Title")}</span>
              <span>{tHome("trust4Title")}</span>
            </div>
          </div>

          {/* Bottom 3-Card Bento Strip inside Hero */}
          <div className="relative z-10 mt-8 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
            {/* Bento 1: Featured Corridor Carousel Card */}
            <div className="rounded-[24px] border border-white/80 bg-white/88 p-3 shadow-lg backdrop-blur-md lg:col-span-5">
              <div className="grid h-full grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="relative min-h-[148px] overflow-hidden rounded-2xl bg-zinc-900 sm:col-span-5">
                  <img
                    key={activeFeatured?.slug ?? "loading"}
                    src={activeFeatured?.image ?? "/images/kolkata-metro-warm.jpg"}
                    alt={activeFeatured?.title ?? ""}
                    width={420}
                    height={320}
                    className="bento-fade-in h-full w-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/35"
                  />
                  <span className="absolute left-2.5 top-2.5 rounded-full bg-black/45 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
                    {tHome("featuredCorridor")}
                  </span>
                  <div className="absolute bottom-2.5 right-2.5 flex items-center -space-x-2">
                    <span
                      title={tModes("metro")}
                      aria-label={tModes("metro")}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-stone-200/80 bg-white/95 text-zinc-900 shadow-sm ring-2 ring-white/80 backdrop-blur-sm"
                    >
                      <svg
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="5" y="3" width="14" height="14" rx="3" />
                        <path d="M5 11h14" />
                        <path d="M9 17l-2 4M15 17l2 4" />
                        <circle cx="9" cy="14" r="0.8" fill="currentColor" stroke="none" />
                        <circle cx="15" cy="14" r="0.8" fill="currentColor" stroke="none" />
                      </svg>
                    </span>
                    <span
                      title={tModes("city_bus")}
                      aria-label={tModes("city_bus")}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-stone-200/80 bg-white/95 text-zinc-900 shadow-sm ring-2 ring-white/80 backdrop-blur-sm"
                    >
                      <svg
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="3" y="5" width="18" height="12" rx="2.5" />
                        <path d="M3 11h18" />
                        <circle cx="7.5" cy="18.5" r="1.5" />
                        <circle cx="16.5" cy="18.5" r="1.5" />
                      </svg>
                    </span>
                    <Link
                      to="/search"
                      aria-label={tHome("openSearchCta")}
                      title={tHome("openSearchCta")}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 text-white shadow-sm ring-2 ring-white transition hover:scale-105 hover:bg-zinc-800"
                    >
                      <svg
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      >
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </Link>
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-2 py-1 pr-1 sm:col-span-7">
                  {activeFeatured ? (
                    <>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#8a6536]">
                            {activeFeatured.fare}
                          </span>
                          <span className="text-[11px] font-bold tabular-nums text-zinc-400">
                            {String(safeFeaturedIndex + 1).padStart(2, "0")} /{" "}
                            {String(totalFeatured).padStart(2, "0")}
                          </span>
                        </div>
                        <h2
                          key={`title-${activeFeatured.slug}`}
                          className="bento-fade-in mt-1 text-base font-extrabold tracking-tight text-zinc-900"
                        >
                          {activeFeatured.title}
                        </h2>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-600">
                          {activeFeatured.desc}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="space-y-2">
                          <Link
                            to={`/route/${activeFeatured.slug}`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-zinc-900 transition hover:text-[#8a6536]"
                          >
                            <span>{tHome("viewGuide")}</span>
                            <span aria-hidden="true">→</span>
                          </Link>
                          <div className="flex items-center gap-1.5">
                            {popularCorridors.map((c, idx) => (
                              <button
                                key={c.slug}
                                type="button"
                                onClick={() => setFeaturedIndex(idx)}
                                aria-label={`${idx + 1}: ${c.title}`}
                                className={`h-1 rounded-full transition-all ${
                                  idx === safeFeaturedIndex ? "w-5 bg-zinc-900" : "w-2.5 bg-zinc-300"
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={prevFeatured}
                            aria-label={tHome("prevSlide")}
                            className="tap-target inline-flex h-9 w-9 items-center justify-center rounded-full border border-stone-200 bg-white text-zinc-700 transition hover:bg-stone-100"
                          >
                            <span aria-hidden="true">←</span>
                          </button>
                          <button
                            type="button"
                            onClick={nextFeatured}
                            aria-label={tHome("nextSlide")}
                            className="tap-target inline-flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 text-white transition hover:bg-zinc-800"
                          >
                            <span aria-hidden="true">→</span>
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="flex h-full flex-col justify-between gap-3 py-2">
                      <div className="space-y-2">
                        <div className="shimmer-bone h-3 w-20 rounded-full" />
                        <div className="shimmer-bone h-5 w-40 rounded-lg" />
                        <div className="shimmer-bone h-3 w-full rounded-md" />
                      </div>
                      <Link
                        to="/search"
                        className="inline-flex items-center gap-1 text-xs font-bold text-zinc-900 transition hover:text-[#8a6536]"
                      >
                        <span>{tHome("openSearchCta")}</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bento 2: Coverage Stats Glass Card */}
            <div className="grid grid-cols-3 items-center gap-3 rounded-[24px] border border-white/80 bg-white/82 px-5 py-5 shadow-lg backdrop-blur-md lg:col-span-4">
              <div className="space-y-1">
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 text-zinc-700"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4" />
                </svg>
                <p className="text-xl font-extrabold tabular-nums text-zinc-900 sm:text-2xl">
                  {coverage ? coverage.stops_count : "—"}
                </p>
                <p className="text-[11px] font-medium text-zinc-600">{tHome("statStops")}</p>
              </div>

              <div className="space-y-1">
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 text-zinc-700"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" strokeLinecap="round" />
                </svg>
                <p className="text-xl font-extrabold tabular-nums text-zinc-900 sm:text-2xl">
                  {coverage ? coverage.legs_count : "—"}
                </p>
                <p className="text-[11px] font-medium text-zinc-600">{tHome("statLegs")}</p>
              </div>

              <div className="space-y-1">
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 text-zinc-700"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18" />
                </svg>
                <p className="text-xl font-extrabold tabular-nums text-zinc-900 sm:text-2xl">
                  {coverage ? coverage.fare_observations_count : "—"}
                </p>
                <p className="text-[11px] font-medium text-zinc-600">{tHome("statReports")}</p>
              </div>
            </div>

            {/* Bento 3: Dark Glass Contribute CTA Card */}
            <Link
              to="/contribute"
              className="group flex flex-col justify-between gap-4 rounded-[24px] border border-white/15 bg-zinc-900/85 p-5 text-white shadow-xl backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-zinc-900 lg:col-span-3"
            >
              <div className="flex items-center justify-between gap-3">
                <img
                  src="/images/banner-commute-photo.jpg"
                  alt=""
                  width={64}
                  height={64}
                  className="h-11 w-11 rounded-full object-cover ring-2 ring-white/25"
                />
                <span
                  aria-hidden="true"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-bold text-zinc-900 transition group-hover:scale-105"
                >
                  ↗
                </span>
              </div>
              <div>
                <h2 className="text-base font-bold leading-snug text-white">
                  {tHome("promoTitle")}
                </h2>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-300">
                  {tHome("promoSubtitle")}
                </p>
              </div>
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto mt-10 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#8a6536]">
              {tHome("corridorsEyebrow")}
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
              {tHome("corridorsTitle")}
            </h2>
            <p className="max-w-2xl text-sm text-zinc-600">{tHome("corridorsSubtitle")}</p>
          </div>
          <Link
            to="/hubs"
            className="tap-target inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-zinc-900 shadow-sm transition hover:bg-stone-50 sm:text-sm"
          >
            <span>{tHome("corridorsLink")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {popularCorridors.map((corridor) => (
            <Link
              key={corridor.slug}
              to={`/route/${corridor.slug}`}
              className="group relative block aspect-[4/3] overflow-hidden rounded-[24px] border border-white/80 bg-zinc-900 shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-xl"
            >
              <img
                src={corridor.image}
                alt={corridor.title}
                width={640}
                height={480}
                loading="lazy"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-zinc-950/85 via-zinc-950/25 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 text-white">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-extrabold tracking-tight text-white">
                    {corridor.title}
                  </h3>
                  <p className="line-clamp-1 text-xs text-stone-200">{corridor.desc}</p>
                </div>
                <span
                  aria-hidden="true"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-zinc-900 shadow-sm transition group-hover:bg-[#facc15]"
                >
                  →
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-14 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="text-center">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#8a6536]">
            {tHome("whyEyebrow")}
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            {tHome("whyTitle")}
          </h2>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {whyCards.map((card) => (
            <article
              key={card.title}
              className="editorial-card rounded-[24px] border border-stone-200/80 bg-white/90 p-6 text-center shadow-sm"
            >
              <div
                className={`mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl ${card.iconBg}`}
              >
                {card.icon}
              </div>
              <h3 className="mt-4 text-base font-extrabold text-zinc-900">{card.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">{card.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-14 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {serviceCards.map((service) => (
            <Link
              key={service.to}
              to={service.to}
              className="group overflow-hidden rounded-[24px] border border-stone-200/80 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg"
            >
              <div className="aspect-[16/9] w-full overflow-hidden bg-stone-100">
                <img
                  src={service.image}
                  alt={service.title}
                  width={640}
                  height={360}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              </div>
              <div className="p-5">
                <h3 className="text-base font-extrabold text-zinc-900 group-hover:text-[#8a6536]">
                  {service.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600">{service.body}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-14 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#8a6536]">
              {tHome("modesEyebrow")}
            </p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-900">
              {tHome("modesTitle")}
            </h2>
          </div>
          <Link to="/search" className="text-sm font-bold text-zinc-900 transition hover:text-[#8a6536]">
            {tHome("openSearchCta")} →
          </Link>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
          {modeLogos.map((mode) => (
            <Link
              key={mode.label}
              to="/search"
              className="editorial-card group relative block aspect-[4/3] overflow-hidden rounded-[20px] border border-white/80 bg-zinc-900 shadow-sm"
            >
              <img
                src={mode.image}
                alt={mode.label}
                width={480}
                height={360}
                loading="lazy"
                className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-zinc-950/80 via-zinc-950/15 to-transparent"
              />
              <span className="absolute inset-x-3 bottom-2.5 text-sm font-extrabold tracking-tight text-white drop-shadow-sm">
                {mode.label}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-14 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#8a6536]">
            {tHome("dealsEyebrow")}
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-900">
            {tHome("dealsTitle")}
          </h2>
          <p className="mt-1 text-sm text-zinc-600">{tHome("dealsSubtitle")}</p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {popularCorridors.map((deal) => (
            <Link
              key={`deal-${deal.slug}`}
              to={`/route/${deal.slug}`}
              className="group flex flex-col overflow-hidden rounded-[24px] border border-stone-200/80 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-stone-100">
                <img
                  src={deal.image}
                  alt={deal.title}
                  width={640}
                  height={400}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <span className="absolute right-3 top-3 rounded-full bg-zinc-900/85 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
                  {deal.badge}
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <TierBadge tier={deal.tier} />
                  </div>
                  <h3 className="text-sm font-extrabold text-zinc-900">{deal.title}</h3>
                  <p className="line-clamp-2 text-xs text-zinc-600">{deal.desc}</p>
                  <ConfidenceBadge
                    confidence={deal.confidence}
                    nReports={deal.nReports}
                    showReportCount={deal.confidence !== "official"}
                  />
                </div>
                <div className="flex items-center justify-between border-t border-stone-100 pt-3">
                  <span className="text-base font-extrabold tabular-nums text-[#8a6536]">
                    {deal.fare}
                  </span>
                  <span
                    aria-hidden="true"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-stone-100 text-sm font-bold text-zinc-900 transition group-hover:bg-zinc-900 group-hover:text-white"
                  >
                    →
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>

        <div className="mt-7 text-center">
          <Link
            to="/hubs"
            className="tap-target inline-flex items-center gap-2 rounded-full bg-zinc-900 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-zinc-800"
          >
            <span>{tHome("dealsCta")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      <section className="mx-auto mt-14 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="text-center">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#8a6536]">
            {tHome("reviewsEyebrow")}
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            {tHome("reviewsTitle")}
          </h2>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {reviews.map((rev) => (
            <article
              key={rev.name}
              className="flex flex-col justify-between gap-4 rounded-[24px] border border-stone-200/80 bg-white p-6 shadow-sm"
            >
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${rev.tint}`}
                  >
                    {rev.initials}
                  </span>
                  <div className="leading-tight">
                    <p className="text-sm font-extrabold text-zinc-900">{rev.name}</p>
                    <p className="text-xs text-zinc-600">{rev.meta}</p>
                  </div>
                </div>
                <p aria-label="5 out of 5 stars" className="text-sm tracking-wide text-[#b45309]">
                  ★★★★★
                </p>
                <p className="text-xs leading-relaxed text-zinc-600 [text-wrap:pretty]">
                  {rev.text}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
