"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { GroupSizeStepper, type GroupSize } from "@/components/GroupSizeStepper";
import { PlaceInput, type SelectedPlace } from "@/components/PlaceInput";
import { PreferenceChips, type Preference } from "@/components/PreferenceChips";
import { getCoverage, searchJourneys, type SearchRequest } from "@/lib/api";

function endpointParams(prefix: "o" | "d", place: SelectedPlace, params: URLSearchParams) {
  if (place.id) {
    params.set(`${prefix}Stop`, place.id);
  } else {
    params.set(`${prefix}Lat`, String(place.lat));
    params.set(`${prefix}Lng`, String(place.lng));
  }
  params.set(`${prefix}Name`, place.name);
}

export default function HomePage() {
  const t = useTranslations("search");
  const tHome = useTranslations("home");
  const locale = useLocale() as "en" | "bn";
  const router = useRouter();
  const queryClient = useQueryClient();

  const [origin, setOrigin] = useState<SelectedPlace | null>(null);
  const [destination, setDestination] = useState<SelectedPlace | null>(null);
  const [preference, setPreference] = useState<Preference>("cheapest");
  const [groupSize, setGroupSize] = useState<GroupSize>(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { data: coverage } = useQuery({
    queryKey: ["coverage-summary"],
    queryFn: () => getCoverage(),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!origin || !destination) {
      setErrorMsg(t("selectBothError"));
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);

    const payload: SearchRequest = {
      origin: origin.id ? { stop_id: origin.id } : { lat: origin.lat, lng: origin.lng },
      destination: destination.id
        ? { stop_id: destination.id }
        : { lat: destination.lat, lng: destination.lng },
      preference,
      group_size: groupSize,
      lang: locale,
    };

    const params = new URLSearchParams();
    endpointParams("o", origin, params);
    endpointParams("d", destination, params);
    params.set("pref", preference);
    params.set("group", String(groupSize));

    try {
      const response = await queryClient.fetchQuery({
        queryKey: ["journey-search", params.toString(), locale],
        queryFn: () => searchJourneys(payload),
        staleTime: 60 * 1000,
      });
      queryClient.setQueryData(["search-snapshot", response.search_id], response);
    } catch {
      // Let /results display error or retry state
    } finally {
      setSubmitting(false);
    }

    router.push(`/results?${params.toString()}`);
  }

  const featureCards = [
    {
      href: "/route/sealdah-to-sector-v",
      title: tHome("card1Title"),
      body: tHome("card1Body"),
      bg: "bg-[#eef5ff] hover:bg-[#e3efff]",
      popular: false,
      icon: (
        <svg aria-hidden="true" className="h-7 w-7 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="4" y="3" width="16" height="14" rx="3" />
          <path d="M4 11h16M8 17l-2 4M16 17l2 4M9 7h.01M15 7h.01" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      href: "/route/sealdah-to-howrah",
      title: tHome("card2Title"),
      body: tHome("card2Body"),
      bg: "bg-[#fef8ea] hover:bg-[#fcf1d4]",
      popular: true,
      icon: (
        <svg aria-hidden="true" className="h-7 w-7 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M5 17h14l-1.5-7.5A2 2 0 0 0 15.54 8H8.46A2 2 0 0 0 6.5 9.5L5 17z" strokeLinejoin="round" />
          <circle cx="7.5" cy="17.5" r="1.5" />
          <circle cx="16.5" cy="17.5" r="1.5" />
          <path d="M9 8V5h6v3" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      href: "/route/howrah-to-esplanade",
      title: tHome("card3Title"),
      body: tHome("card3Body"),
      bg: "bg-[#f3f6fb] hover:bg-[#e9eff8]",
      popular: false,
      icon: (
        <svg aria-hidden="true" className="h-7 w-7 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M3 16l2-7h14l2 7M5 16v3M19 16v3M6 12h12" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 20c2 0 3-1 4-1s2 1 4 1 3-1 4-1 2 1 4 1" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      href: "/contribute",
      title: tHome("card4Title"),
      body: tHome("card4Body"),
      bg: "bg-[#eef6f4] hover:bg-[#e1f0ec]",
      popular: false,
      icon: (
        <svg aria-hidden="true" className="h-7 w-7 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 21s7-5.33 7-11a7 7 0 1 0-14 0c0 5.67 7 11 7 11z" strokeLinejoin="round" />
          <path d="M9.5 10l1.8 1.8L14.8 8.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
  ];

  const corridorCards = [
    {
      slug: "howrah-to-esplanade",
      image: "/images/corridor-howrah.svg",
      badge: "🚇",
      title: tHome("corridor1Name"),
      desc: tHome("corridor1Desc"),
    },
    {
      slug: "sealdah-to-sector-v",
      image: "/images/corridor-sectorv.svg",
      badge: "🚆",
      title: tHome("corridor2Name"),
      desc: tHome("corridor2Desc"),
    },
    {
      slug: "ultadanga-to-airport",
      image: "/images/corridor-airport.svg",
      badge: "✈️",
      title: tHome("corridor3Name"),
      desc: tHome("corridor3Desc"),
    },
  ];

  const stats = [
    {
      value: `${coverage?.stops_count ?? 10}+`,
      label: tHome("statStops"),
      icon: (
        <svg aria-hidden="true" className="h-5 w-5 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 21s6-5 6-10a6 6 0 1 0-12 0c0 5 6 10 6 10z" />
          <circle cx="12" cy="11" r="2" />
        </svg>
      ),
    },
    {
      value: `${coverage?.legs_count ?? 38}+`,
      label: tHome("statLegs"),
      icon: (
        <svg aria-hidden="true" className="h-5 w-5 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 17l5-5 4 4 7-8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M16 8h4v4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      value: `${coverage?.fare_observations_count ?? 14}+`,
      label: tHome("statReports"),
      icon: (
        <svg aria-hidden="true" className="h-5 w-5 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
        </svg>
      ),
    },
    {
      value: `${coverage?.route_pages_count ?? 5}+`,
      label: tHome("statRoutes"),
      icon: (
        <svg aria-hidden="true" className="h-5 w-5 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  return (
    <main className="pb-14">
      {/* Hero section */}
      <section className="relative overflow-x-clip border-b border-border/70 bg-surface">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-full lg:block lg:w-[62%]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/hero-kolkata.svg"
            alt=""
            width={960}
            height={640}
            fetchPriority="high"
            className="h-full w-full object-cover object-right opacity-90"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-white via-white/65 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white to-transparent" />
        </div>

        <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-8 sm:px-6 lg:pb-14 lg:pt-12">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
            {/* Left hero narrative */}
            <div className="space-y-6 lg:col-span-6">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-ink-muted">
                {tHome("eyebrow")}
              </p>

              <h1
                className="font-extrabold tracking-tight text-ink [text-wrap:balance]"
                style={{ fontSize: "clamp(2.1rem, 1.4rem + 2.5vw, 3.4rem)", lineHeight: 1.08 }}
              >
                {tHome("heroLine1")}
                <span className="block text-highlight">{tHome("heroLine2")}</span>
              </h1>

              <p className="max-w-lg text-base leading-relaxed text-ink-muted sm:text-lg [text-wrap:pretty]">
                {t("subtitle")}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/hubs"
                  className="tap-target inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-brand-ink shadow-sm transition hover:bg-brand-hover"
                >
                  <span>{tHome("ctaHubs")}</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link
                  href="/contribute"
                  className="tap-target inline-flex items-center gap-2 rounded-full border border-border bg-surface/95 px-6 py-3 text-sm font-semibold text-ink shadow-sm transition hover:bg-surface-muted"
                >
                  <span>{tHome("ctaContribute")}</span>
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-3 border-t border-border/70 pt-5 sm:grid-cols-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-highlight">
                    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    </svg>
                  </span>
                  <div className="leading-tight">
                    <p className="text-xs font-bold text-ink">{tHome("trust1Title")}</p>
                    <p className="text-[11px] text-ink-muted">{tHome("trust1Sub")}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-highlight">
                    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                      <circle cx="12" cy="12" r="9" />
                    </svg>
                  </span>
                  <div className="leading-tight">
                    <p className="text-xs font-bold text-ink">{tHome("trust2Title")}</p>
                    <p className="text-[11px] text-ink-muted">{tHome("trust2Sub")}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-highlight">
                    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18" />
                    </svg>
                  </span>
                  <div className="leading-tight">
                    <p className="text-xs font-bold text-ink">{tHome("trust3Title")}</p>
                    <p className="text-[11px] text-ink-muted">{tHome("trust3Sub")}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right column: Raasta interactive search card + floating corridor pill */}
            <div className="space-y-4 lg:col-span-6">
              <search>
                <form
                  onSubmit={handleSubmit}
                  className="space-y-4 rounded-3xl border border-border/90 bg-surface/95 p-5 shadow-xl shadow-slate-900/5 backdrop-blur-sm sm:p-6"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-ink">{tHome("searchHeading")}</h2>
                    <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-highlight">
                      {tHome("searchBadge")}
                    </span>
                  </div>

                  <PlaceInput
                    label={t("fromLabel")}
                    placeholder={t("fromPlaceholder")}
                    value={origin}
                    onSelect={setOrigin}
                    showGps
                  />

                  <PlaceInput
                    label={t("toLabel")}
                    placeholder={t("toPlaceholder")}
                    value={destination}
                    onSelect={setDestination}
                  />

                  <PreferenceChips value={preference} onChange={setPreference} />

                  <GroupSizeStepper value={groupSize} onChange={setGroupSize} />

                  {errorMsg ? (
                    <p role="alert" className="text-sm font-medium text-red-700">
                      {errorMsg}
                    </p>
                  ) : null}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="tap-target flex w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-3.5 text-base font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover disabled:opacity-60"
                  >
                    <span>{submitting ? "..." : t("submit")}</span>
                    <span aria-hidden="true">→</span>
                  </button>
                </form>
              </search>

              <div className="flex justify-end">
                <Link
                  href="/route/howrah-to-esplanade"
                  className="inline-flex items-center gap-3 rounded-full border border-border/90 bg-surface/95 py-2 pl-2.5 pr-4 shadow-md transition hover:-translate-y-0.5 hover:shadow-lg"
                >
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-sm">
                    🚇
                  </span>
                  <span className="leading-tight">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                      {tHome("floatingLabel")}
                    </span>
                    <span className="block text-xs font-bold text-ink">
                      {tHome("floatingTitle")}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-muted text-xs font-bold text-ink"
                  >
                    →
                  </span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 pastel transit mode / feature cards */}
      <section className="mx-auto mt-10 max-w-6xl px-4 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {featureCards.map((card) => (
            <Link key={card.href} href={card.href} className="group block focus-visible:rounded-2xl">
              <article
                className={`relative flex h-full flex-col justify-between gap-5 rounded-2xl border border-border/60 p-5 transition duration-150 group-hover:-translate-y-0.5 group-hover:shadow-md ${card.bg}`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-surface/80 shadow-sm">
                      {card.icon}
                    </span>
                    {card.popular ? (
                      <span className="rounded-full bg-amber-400/90 px-2.5 py-0.5 text-[11px] font-bold text-slate-900">
                        {tHome("popularBadge")}
                      </span>
                    ) : null}
                  </div>
                  <h2 className="text-lg font-bold tracking-tight text-ink">{card.title}</h2>
                  <p className="text-sm leading-relaxed text-ink-muted">{card.body}</p>
                </div>

                <span
                  aria-hidden="true"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-sm font-bold text-ink transition group-hover:border-brand group-hover:bg-brand group-hover:text-brand-ink"
                >
                  →
                </span>
              </article>
            </Link>
          ))}
        </div>
      </section>

      {/* Top Corridors Showcase */}
      <section className="mx-auto mt-14 max-w-6xl px-4 sm:px-6">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink-muted">
              {tHome("corridorsEyebrow")}
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl [text-wrap:balance]">
              {tHome("corridorsTitle")}
            </h2>
            <p className="text-sm leading-relaxed text-ink-muted [text-wrap:pretty]">
              {tHome("corridorsSubtitle")}
            </p>
            <Link
              href="/hubs"
              className="tap-target inline-flex items-center gap-2 border-b-2 border-amber-400 pb-0.5 text-sm font-bold text-ink transition hover:text-highlight"
            >
              <span>{tHome("corridorsLink")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-3 lg:col-span-8">
            {corridorCards.map((corridor) => (
              <Link
                key={corridor.slug}
                href={`/route/${corridor.slug}`}
                className="group block focus-visible:rounded-2xl"
              >
                <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition duration-150 group-hover:-translate-y-0.5 group-hover:shadow-md">
                  <div className="relative aspect-[16/10] w-full bg-surface-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={corridor.image}
                      alt={corridor.title}
                      width={640}
                      height={400}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="relative flex flex-1 flex-col justify-between gap-4 p-4 pt-6">
                    <span
                      aria-hidden="true"
                      className="absolute -top-5 left-4 inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-surface text-base shadow-sm"
                    >
                      {corridor.badge}
                    </span>
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-extrabold uppercase tracking-wide text-ink">
                        {corridor.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-ink-muted">{corridor.desc}</p>
                    </div>
                    <div className="flex justify-end">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface-muted text-xs font-bold text-ink transition group-hover:border-brand group-hover:bg-brand group-hover:text-brand-ink"
                      >
                        →
                      </span>
                    </div>
                  </div>
                </article>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Mid-page Experience Banner */}
      <section className="mx-auto mt-14 max-w-6xl px-4 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-border bg-surface shadow-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 hidden w-2/3 md:block"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/banner-commuters.svg"
              alt=""
              width={960}
              height={320}
              loading="lazy"
              className="h-full w-full object-cover object-right"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-white via-white/75 to-transparent" />
          </div>

          <div className="relative flex flex-col items-start justify-between gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="flex items-start gap-4 sm:items-center">
              <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface-muted text-brand">
                <svg aria-hidden="true" className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
                </svg>
              </span>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-ink-muted">{tHome("bannerEyebrow")}</p>
                <h2 className="text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
                  {tHome("bannerTitle")}
                </h2>
                <p className="text-sm text-ink-muted">{tHome("bannerSubtitle")}</p>
              </div>
            </div>

            <Link
              href="/contribute"
              className="tap-target relative z-10 inline-flex shrink-0 items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-brand-ink shadow-sm transition hover:bg-brand-hover"
            >
              <span>{tHome("bannerCta")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Bottom Stats + Commuter Quote */}
      <section className="mx-auto mt-10 max-w-6xl px-4 sm:px-6">
        <div className="grid items-center gap-6 rounded-3xl border border-border/80 bg-surface-muted/40 p-6 lg:grid-cols-12">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:col-span-7">
            {stats.map((item) => (
              <div key={item.label} className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface shadow-sm">
                  {item.icon}
                </span>
                <div className="leading-tight">
                  <p className="text-xl font-extrabold tracking-tight text-ink">{item.value}</p>
                  <p className="text-xs font-medium text-ink-muted">{item.label}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-3.5 border-t border-border pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <span
              aria-hidden="true"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-brand-ink"
            >
              AC
            </span>
            <blockquote className="space-y-1">
              <p className="text-xs leading-relaxed text-ink-muted">{tHome("quoteText")}</p>
              <footer className="text-xs font-bold text-ink">
                — {tHome("quoteAuthor")}{" "}
                <span className="font-normal text-ink-muted">· {tHome("quoteMeta")}</span>
              </footer>
            </blockquote>
          </div>
        </div>
      </section>
    </main>
  );
}
