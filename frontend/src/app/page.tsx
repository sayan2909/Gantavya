"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { GroupSizeStepper, type GroupSize } from "@/components/GroupSizeStepper";
import { PlaceInput, type SelectedPlace } from "@/components/PlaceInput";
import { type Preference } from "@/components/PreferenceChips";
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

const PREF_TABS: Array<{ value: Preference; key: "prefCheapest" | "prefFastest" | "prefComfortable" }> = [
  { value: "cheapest", key: "prefCheapest" },
  { value: "fastest", key: "prefFastest" },
  { value: "comfortable", key: "prefComfortable" },
];

export default function HomePage() {
  const t = useTranslations("search");
  const tHome = useTranslations("home");
  const tModes = useTranslations("modes");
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

  function handleSwapPlaces() {
    setOrigin(destination);
    setDestination(origin);
    setErrorMsg(null);
  }

  const popularCorridors = [
    {
      slug: "howrah-to-esplanade",
      image: "/images/corridor-howrah-photo.jpg",
      title: tHome("corridor1Name"),
      desc: tHome("corridor1Desc"),
      fare: "₹10 – ₹35",
      badge: tHome("popularBadge"),
    },
    {
      slug: "sealdah-to-sector-v",
      image: "/images/corridor-sectorv-photo.jpg",
      title: tHome("corridor2Name"),
      desc: tHome("corridor2Desc"),
      fare: "₹20 – ₹45",
      badge: tHome("popularBadge"),
    },
    {
      slug: "ultadanga-to-airport",
      image: "/images/corridor-airport-photo.jpg",
      title: tHome("corridor3Name"),
      desc: tHome("corridor3Desc"),
      fare: "₹35 – ₹120",
      badge: tHome("searchBadge"),
    },
    {
      slug: "sealdah-to-howrah",
      image: "/images/corridor-esplanade-photo.jpg",
      title: tHome("corridor4Name"),
      desc: tHome("corridor4Desc"),
      fare: "₹15 – ₹80",
      badge: tHome("searchBadge"),
    },
  ];

  const whyCards = [
    {
      title: tHome("trust1Title"),
      body: tHome("trust1Sub"),
      iconBg: "bg-amber-100 text-amber-800",
      icon: (
        <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ),
    },
    {
      title: tHome("trust2Title"),
      body: tHome("trust2Sub"),
      iconBg: "bg-blue-100 text-[#1a65eb]",
      icon: (
        <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="12" cy="12" r="9" />
        </svg>
      ),
    },
    {
      title: tHome("trust3Title"),
      body: tHome("trust3Sub"),
      iconBg: "bg-emerald-100 text-emerald-700",
      icon: (
        <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18" />
        </svg>
      ),
    },
    {
      title: tHome("trust4Title"),
      body: tHome("trust4Sub"),
      iconBg: "bg-indigo-100 text-indigo-700",
      icon: (
        <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  const serviceCards = [
    {
      href: "/route/sealdah-to-sector-v",
      image: "/images/corridor-sectorv-photo.jpg",
      title: tHome("card1Title"),
      body: tHome("card1Body"),
    },
    {
      href: "/route/sealdah-to-howrah",
      image: "/images/corridor-esplanade-photo.jpg",
      title: tHome("card2Title"),
      body: tHome("card2Body"),
    },
    {
      href: "/route/howrah-to-esplanade",
      image: "/images/corridor-howrah-photo.jpg",
      title: tHome("card3Title"),
      body: tHome("card3Body"),
    },
  ];

  const modeLogos = [
    { label: tModes("metro"), emoji: "🚇", color: "text-[#1a65eb]" },
    { label: tModes("city_bus"), emoji: "🚌", color: "text-emerald-700" },
    { label: tModes("auto"), emoji: "🛺", color: "text-amber-700" },
    { label: tModes("toto"), emoji: "🔋", color: "text-teal-700" },
    { label: tModes("ferry"), emoji: "⛴️", color: "text-sky-700" },
    { label: tModes("yellow_taxi"), emoji: "🚕", color: "text-yellow-700" },
  ];

  const reviews = [
    {
      initials: "AC",
      name: tHome("quoteAuthor"),
      meta: tHome("quoteMeta"),
      text: tHome("quoteText"),
      tint: "bg-blue-100 text-[#0d3b8c]",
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
    <main className="bg-[#f4f7fb] pb-16">
      {/* 1. Full-Bleed Scenic Hero Banner */}
      <section className="relative overflow-hidden bg-[#061838] text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-kolkata-scenic.jpg"
          alt=""
          width={1600}
          height={900}
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(100deg, rgba(6,24,56,0.92) 0%, rgba(10,38,88,0.78) 45%, rgba(10,38,88,0.28) 100%)",
          }}
        />

        <div className="relative mx-auto w-full px-4 pb-24 pt-12 sm:px-6 sm:pb-28 sm:pt-16 lg:px-10 lg:pb-32 lg:pt-20 xl:px-14">
          <div className="max-w-2xl space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-blue-200">
              {tHome("eyebrow")}
            </p>
            <h1
              className="font-extrabold tracking-tight text-white [text-wrap:balance]"
              style={{ fontSize: "clamp(2.2rem, 1.4rem + 2.8vw, 3.85rem)", lineHeight: 1.06 }}
            >
              {tHome("heroLine1")}
              <span className="mt-1 block">
                <span className="text-[#7cc4ff]">{tHome("heroLine2")} </span>
                <span className="italic text-[#facc15]">{tHome("heroAccent")}</span>
              </span>
            </h1>
            <p className="max-w-lg text-sm leading-relaxed text-blue-100/90 sm:text-base [text-wrap:pretty]">
              {t("subtitle")}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Overlapping Floating Horizontal Search Card */}
      <section
        id="route-planner"
        className="relative z-20 mx-auto -mt-14 w-full px-4 sm:-mt-16 sm:px-6 lg:px-10 xl:px-14"
      >
        <search>
          <form onSubmit={handleSubmit}>
            {/* Attached Top Preference Tabs */}
            <fieldset className="inline-flex flex-wrap gap-1 rounded-t-2xl border border-b-0 border-slate-200/80 bg-white p-1.5 shadow-sm">
              <legend className="sr-only">{t("preferenceLabel")}</legend>
              {PREF_TABS.map((opt) => {
                const active = preference === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={`tap-target inline-flex cursor-pointer items-center justify-center rounded-xl px-4 py-1.5 text-xs font-bold transition sm:min-h-[38px] sm:text-sm ${
                      active
                        ? "bg-[#1a65eb] text-white shadow-sm"
                        : "text-ink-muted hover:bg-slate-100 hover:text-ink"
                    }`}
                  >
                    <input
                      type="radio"
                      name="preference"
                      value={opt.value}
                      checked={active}
                      onChange={() => setPreference(opt.value)}
                      className="sr-only"
                    />
                    <span>{t(opt.key)}</span>
                  </label>
                );
              })}
            </fieldset>

            {/* Main Horizontal Search Bar */}
            <div className="surface-elevated rounded-3xl rounded-tl-none border border-slate-200/90 bg-white p-4 sm:p-5">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
                <div className="lg:col-span-4">
                  <PlaceInput
                    label={t("fromLabel")}
                    placeholder={t("fromPlaceholder")}
                    value={origin}
                    onSelect={setOrigin}
                    showGps
                  />
                </div>

                <div className="flex justify-center lg:col-span-1 lg:pb-0.5">
                  <button
                    type="button"
                    onClick={handleSwapPlaces}
                    aria-label={t("swapPlaces")}
                    title={t("swapPlaces")}
                    className="tap-target inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-ink-muted transition hover:border-[#1a65eb] hover:bg-blue-50 hover:text-[#1a65eb]"
                  >
                    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>

                <div className="lg:col-span-4">
                  <PlaceInput
                    label={t("toLabel")}
                    placeholder={t("toPlaceholder")}
                    value={destination}
                    onSelect={setDestination}
                  />
                </div>

                <div className="lg:col-span-2">
                  <GroupSizeStepper value={groupSize} onChange={setGroupSize} />
                </div>

                <div className="lg:col-span-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    aria-label={t("submit")}
                    className="tap-target flex h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#1a65eb] px-5 text-sm font-bold text-white shadow-md transition hover:bg-[#1554c7] disabled:opacity-60 lg:px-0"
                  >
                    <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                      <circle cx="11" cy="11" r="7" />
                      <path d="M21 21l-4.35-4.35" strokeLinecap="round" />
                    </svg>
                    <span className="lg:sr-only">{submitting ? "..." : t("submit")}</span>
                  </button>
                </div>
              </div>

              {errorMsg ? (
                <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                  {errorMsg}
                </p>
              ) : null}
            </div>
          </form>
        </search>

        {/* 3. Trust Strip right under Search Bar */}
        <div className="mt-6 grid grid-cols-1 gap-4 px-2 sm:grid-cols-2 lg:grid-cols-4">
          {whyCards.map((item) => (
            <div key={item.title} className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100/80 text-[#1a65eb]">
                {item.icon}
              </span>
              <div className="leading-tight">
                <p className="text-xs font-extrabold text-ink">{item.title}</p>
                <p className="text-[11px] text-ink-muted">{item.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Explore Popular Corridors (Photo Tile Grid) */}
      <section className="mx-auto mt-14 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-ink-muted">
              {tHome("corridorsEyebrow")}
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              {tHome("corridorsTitle")}
            </h2>
            <p className="max-w-2xl text-sm text-ink-muted">{tHome("corridorsSubtitle")}</p>
          </div>
          <Link
            href="/hubs"
            className="tap-target inline-flex items-center gap-1.5 text-sm font-bold text-[#1a65eb] transition hover:underline"
          >
            <span>{tHome("corridorsLink")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {popularCorridors.map((corridor) => (
            <Link
              key={corridor.slug}
              href={`/route/${corridor.slug}`}
              className="group relative block aspect-[4/3] overflow-hidden rounded-2xl bg-slate-900 shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-xl"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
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
                className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 text-white">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-extrabold tracking-tight text-white">
                    {corridor.title}
                  </h3>
                  <p className="line-clamp-1 text-xs text-blue-100/85">{corridor.desc}</p>
                </div>
                <span
                  aria-hidden="true"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-[#0b234d] shadow-sm transition group-hover:bg-[#facc15]"
                >
                  →
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 5. Dark Navy Split Promo Card */}
      <section className="mx-auto mt-14 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="relative overflow-hidden rounded-3xl bg-[#081e44] text-white shadow-xl">
          <div className="grid items-center lg:grid-cols-12">
            <div className="relative z-10 space-y-4 p-7 sm:p-10 lg:col-span-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-blue-200">
                {tHome("promoEyebrow")}
              </p>
              <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {tHome("promoTitle")}
              </h2>
              <p className="max-w-md text-sm leading-relaxed text-blue-100/90">
                {tHome("promoSubtitle")}
              </p>
              <div className="pt-1">
                <Link
                  href="/contribute"
                  className="tap-target inline-flex items-center gap-2 rounded-full bg-[#facc15] px-6 py-3 text-sm font-extrabold text-slate-950 shadow-md transition hover:-translate-y-0.5 hover:bg-[#eab308]"
                >
                  <span>{tHome("ctaContribute")}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </div>

            <div className="relative h-56 sm:h-64 lg:col-span-6 lg:h-full lg:min-h-[260px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/banner-commute-photo.jpg"
                alt=""
                width={960}
                height={540}
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#081e44] via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#081e44] lg:via-[#081e44]/40 lg:to-transparent"
              />
              <div className="absolute right-6 top-6 flex h-20 w-20 flex-col items-center justify-center rounded-full bg-[#facc15] text-center text-slate-950 shadow-lg ring-4 ring-[#facc15]/30">
                <span className="text-[10px] font-bold uppercase tracking-wider">
                  {tHome("promoBadgeLabel")}
                </span>
                <span className="text-base font-extrabold leading-tight">
                  {tHome("promoBadgeValue")}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Why Choose Gantavya? (4-Card Feature Grid) */}
      <section className="mx-auto mt-16 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="text-center">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#1a65eb]">
            {tHome("whyEyebrow")}
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            {tHome("whyTitle")}
          </h2>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {whyCards.map((card) => (
            <article
              key={card.title}
              className="surface-card rounded-2xl border border-slate-200/80 bg-white p-6 text-center transition duration-200 hover:-translate-y-0.5 hover:shadow-md"
            >
              <div
                className={`mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl ${card.iconBg}`}
              >
                {card.icon}
              </div>
              <h3 className="mt-4 text-base font-extrabold text-ink">{card.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{card.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* 7. More Than Just a Map + 3 Transit Service Cards */}
      <section className="mx-auto mt-16 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="overflow-hidden rounded-3xl bg-[#081e44] text-white shadow-xl">
          <div className="grid items-center lg:grid-cols-12">
            <div className="space-y-4 p-7 sm:p-10 lg:col-span-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-blue-200">
                {tHome("bannerEyebrow")}
              </p>
              <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {tHome("bannerTitle")}
              </h2>
              <p className="max-w-md text-sm leading-relaxed text-blue-100/90">
                {tHome("bannerSubtitle")}
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <Link
                  href="/contribute"
                  className="tap-target inline-flex items-center gap-2 rounded-full bg-[#facc15] px-6 py-3 text-sm font-extrabold text-slate-950 shadow-md transition hover:-translate-y-0.5 hover:bg-[#eab308]"
                >
                  <span>{tHome("bannerCta")}</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <span className="text-xs font-semibold text-blue-100/85">
                  {coverage?.stops_count ?? 16}+ {tHome("statStops")} · {coverage?.legs_count ?? 38}+{" "}
                  {tHome("statLegs")}
                </span>
              </div>
            </div>

            <div className="relative h-48 sm:h-60 lg:col-span-6 lg:h-full lg:min-h-[240px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/corridor-howrah-photo.jpg"
                alt=""
                width={960}
                height={540}
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#081e44] via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#081e44] lg:via-[#081e44]/35 lg:to-transparent"
              />
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {serviceCards.map((service) => (
            <Link
              key={service.href}
              href={service.href}
              className="surface-card group overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition duration-200 hover:-translate-y-1 hover:shadow-lg"
            >
              <div className="aspect-[16/9] w-full overflow-hidden bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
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
                <h3 className="text-base font-extrabold text-ink group-hover:text-[#1a65eb]">
                  {service.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">{service.body}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 8. Transit Modes Network Strip */}
      <section className="mx-auto mt-16 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-ink-muted">
              {tHome("modesEyebrow")}
            </p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
              {tHome("modesTitle")}
            </h2>
          </div>
          <Link
            href="/hubs"
            className="text-sm font-bold text-[#1a65eb] transition hover:underline"
          >
            {tHome("corridorsLink")} →
          </Link>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {modeLogos.map((mode) => (
            <div
              key={mode.label}
              className="surface-card flex items-center justify-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-4 py-4 font-bold text-ink"
            >
              <span aria-hidden="true" className="text-xl">
                {mode.emoji}
              </span>
              <span className={`text-sm ${mode.color}`}>{mode.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 9. Top Corridor Fare Guides */}
      <section className="mx-auto mt-16 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-ink-muted">
            {tHome("dealsEyebrow")}
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            {tHome("dealsTitle")}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">{tHome("dealsSubtitle")}</p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {popularCorridors.map((deal) => (
            <Link
              key={`deal-${deal.slug}`}
              href={`/route/${deal.slug}`}
              className="surface-card group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition duration-200 hover:-translate-y-1 hover:shadow-lg"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={deal.image}
                  alt={deal.title}
                  width={640}
                  height={400}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <span className="absolute right-3 top-3 rounded-full bg-[#facc15] px-2.5 py-0.5 text-[11px] font-extrabold text-slate-950 shadow-sm">
                  {deal.badge}
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                <div>
                  <h3 className="text-sm font-extrabold text-ink">{deal.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{deal.desc}</p>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-base font-extrabold tabular-nums text-[#dc2626]">
                    {deal.fare}
                  </span>
                  <span
                    aria-hidden="true"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-sm font-bold text-[#1a65eb] transition group-hover:bg-[#1a65eb] group-hover:text-white"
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
            href="/hubs"
            className="tap-target inline-flex items-center gap-2 rounded-full bg-[#1a65eb] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#1554c7]"
          >
            <span>{tHome("dealsCta")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      {/* 10. What Commuters Say */}
      <section className="mx-auto mt-16 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="text-center">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#1a65eb]">
            {tHome("reviewsEyebrow")}
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            {tHome("reviewsTitle")}
          </h2>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {reviews.map((rev) => (
            <article
              key={rev.name}
              className="surface-card flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-6"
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
                    <p className="text-sm font-extrabold text-ink">{rev.name}</p>
                    <p className="text-xs text-ink-muted">{rev.meta}</p>
                  </div>
                </div>
                <p aria-label="5 out of 5 stars" className="text-sm tracking-wide text-[#f59e0b]">
                  ★★★★★
                </p>
                <p className="text-xs leading-relaxed text-ink-muted [text-wrap:pretty]">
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
