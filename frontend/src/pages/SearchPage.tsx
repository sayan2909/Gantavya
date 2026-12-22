import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { GroupSizeStepper, type GroupSize } from "@/components/GroupSizeStepper";
import { ButtonSpinner } from "@/components/LoadingUI";
import { PlaceInput, type SelectedPlace } from "@/components/PlaceInput";
import { type Preference } from "@/components/PreferenceChips";
import { TierBadge } from "@/components/TierBadge";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { ApiClientError, getCoverage, getHubs, getRoutePages, searchJourneys, type Confidence, type SearchRequest } from "@/lib/api";
import { formatRupeeRangeLabel, pickCorridorImage, pickStopName } from "@/lib/format";

function endpointParams(prefix: "o" | "d", place: SelectedPlace, params: URLSearchParams) {
  if (place.id) {
    params.set(`${prefix}Stop`, place.id);
  }
  if (Number.isFinite(place.lat) && Number.isFinite(place.lng) && (place.lat !== 0 || place.lng !== 0)) {
    params.set(`${prefix}Lat`, String(place.lat));
    params.set(`${prefix}Lng`, String(place.lng));
  }
  params.set(`${prefix}Name`, place.name);
}

function parseInitialPlace(params: URLSearchParams, prefix: "o" | "d"): SelectedPlace | null {
  const stopId = params.get(`${prefix}Stop`);
  const name = params.get(`${prefix}Name`);
  const latRaw = params.get(`${prefix}Lat`);
  const lngRaw = params.get(`${prefix}Lng`);
  const lat = latRaw !== null ? Number(latRaw) : 0;
  const lng = lngRaw !== null ? Number(lngRaw) : 0;

  if (stopId && name) {
    return {
      kind: "stop",
      id: stopId,
      name,
      name_bn: null,
      lat: Number.isFinite(lat) ? lat : 0,
      lng: Number.isFinite(lng) ? lng : 0,
    };
  }
  if (latRaw !== null && lngRaw !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
    return {
      kind: "place",
      id: null,
      name: name || `${lat}, ${lng}`,
      name_bn: null,
      lat,
      lng,
    };
  }
  return null;
}

const PREF_TABS: Array<{ value: Preference; key: "prefCheapest" | "prefFastest" | "prefComfortable" }> = [
  { value: "cheapest", key: "prefCheapest" },
  { value: "fastest", key: "prefFastest" },
  { value: "comfortable", key: "prefComfortable" },
];

const AVOIDABLE_MODES = [
  "auto",
  "toto",
  "city_bus",
  "metro",
  "ferry",
  "yellow_taxi",
  "app_cab",
] as const;

export function SearchPage() {
  const [searchParams] = useSearchParams();
  const t = useTranslations("search");
  const tNav = useTranslations("nav");
  const tHome = useTranslations("home");
  const tCommon = useTranslations("common");
  const tModes = useTranslations("modes");
  const locale = useLocale() as "en" | "bn";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const errorRef = useRef<HTMLParagraphElement>(null);
  const plannerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    document.title = `${tNav("search")} · Gantavya`;
  }, [tNav]);

  const rawPref = searchParams.get("pref");
  const initialPref: Preference =
    rawPref === "fastest" || rawPref === "comfortable" ? rawPref : "cheapest";
  const rawGroup = Number(searchParams.get("group") || "1");
  const initialGroup: GroupSize =
    rawGroup === 2 || rawGroup === 3 || rawGroup === 4 ? rawGroup : 1;
  const rawMaxTransfers = searchParams.get("maxTransfers");
  const initialMaxTransfers =
    rawMaxTransfers !== null && ["0", "1", "2"].includes(rawMaxTransfers)
      ? Number(rawMaxTransfers)
      : null;
  const rawAvoid = searchParams.get("avoid");
  const initialAvoid = rawAvoid
    ? rawAvoid
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean)
    : [];

  const [origin, setOrigin] = useState<SelectedPlace | null>(() =>
    parseInitialPlace(searchParams, "o"),
  );
  const [destination, setDestination] = useState<SelectedPlace | null>(() =>
    parseInitialPlace(searchParams, "d"),
  );
  const [preference, setPreference] = useState<Preference>(initialPref);
  const [groupSize, setGroupSize] = useState<GroupSize>(initialGroup);
  const [maxTransfers, setMaxTransfers] = useState<number | null>(initialMaxTransfers);
  const [avoidModes, setAvoidModes] = useState<string[]>(initialAvoid);
  const [filtersOpen, setFiltersOpen] = useState<boolean>(
    initialMaxTransfers !== null || initialAvoid.length > 0,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const hubsQuery = useQuery({
    queryKey: ["hubs", locale],
    queryFn: () => getHubs(locale),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const hubs = (hubsQuery.data?.hubs ?? []).slice(0, 6);
  const activeFilterCount = (maxTransfers !== null ? 1 : 0) + avoidModes.length;

  function toggleAvoidMode(mode: string) {
    setAvoidModes((prev) =>
      prev.includes(mode) ? prev.filter((item) => item !== mode) : [...prev, mode],
    );
  }

  function clearFilters() {
    setMaxTransfers(null);
    setAvoidModes([]);
  }

  function applyHub(role: "origin" | "destination", hub: (typeof hubs)[number]) {
    const place: SelectedPlace = {
      kind: "stop",
      id: hub.id,
      name: hub.name,
      name_bn: hub.name_bn,
      lat: hub.lat,
      lng: hub.lng,
      landmark_hint: hub.landmark_hint ?? null,
    };
    if (role === "origin") {
      setOrigin(place);
    } else {
      setDestination(place);
    }
    setErrorMsg(null);
    plannerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!origin || !destination) {
      setErrorMsg(t("selectBothError"));
      window.requestAnimationFrame(() => {
        errorRef.current?.focus();
      });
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
      ...(maxTransfers !== null ? { max_transfers: maxTransfers } : {}),
      ...(avoidModes.length > 0 ? { avoid_modes: avoidModes } : {}),
      lang: locale,
    };

    const params = new URLSearchParams();
    endpointParams("o", origin, params);
    endpointParams("d", destination, params);
    params.set("pref", preference);
    params.set("group", String(groupSize));
    if (maxTransfers !== null) {
      params.set("maxTransfers", String(maxTransfers));
    }
    if (avoidModes.length > 0) {
      params.set("avoid", avoidModes.join(","));
    }

    try {
      const response = await queryClient.fetchQuery({
        queryKey: ["journey-search", params.toString(), locale],
        queryFn: async () => {
          try {
            return await searchJourneys(payload);
          } catch (err) {
            const hasOriginCoords =
              Number.isFinite(origin.lat) &&
              Number.isFinite(origin.lng) &&
              (origin.lat !== 0 || origin.lng !== 0);
            const hasDestCoords =
              Number.isFinite(destination.lat) &&
              Number.isFinite(destination.lng) &&
              (destination.lat !== 0 || destination.lng !== 0);
            if (
              err instanceof ApiClientError &&
              err.status === 404 &&
              (origin.id || destination.id) &&
              hasOriginCoords &&
              hasDestCoords
            ) {
              params.delete("oStop");
              params.delete("dStop");
              return searchJourneys({
                ...payload,
                origin: { lat: origin.lat, lng: origin.lng },
                destination: { lat: destination.lat, lng: destination.lng },
              });
            }
            throw err;
          }
        },
        staleTime: 60 * 1000,
        retry: false,
      });
      queryClient.setQueryData(["search-snapshot", response.search_id], response);
    } catch {
      // Let /results display error or retry state
    } finally {
      setSubmitting(false);
    }

    navigate(`/results?${params.toString()}`);
  }

  function handleSwapPlaces() {
    setOrigin(destination);
    setDestination(origin);
    setErrorMsg(null);
  }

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

  const popularCorridors: Array<{
    slug: string;
    image: string;
    title: string;
    desc: string;
    fare: string;
    confidence: Confidence;
    nReports: number;
    tier: 1 | 2 | 3;
  }> = (routePagesData?.route_pages ?? []).slice(0, 4).map((rp, idx) => ({
    slug: rp.slug,
    image: pickCorridorImage(rp.slug, idx),
    title: locale === "bn" && rp.title_bn ? rp.title_bn : rp.title,
    desc: locale === "bn" && rp.intro_bn ? rp.intro_bn : rp.intro ?? `${rp.from_name} → ${rp.to_name}`,
    fare: formatRupeeRangeLabel(rp.min_fare, rp.max_fare) ?? tHome("viewGuide"),
    confidence: rp.confidence ?? "unverified",
    nReports: rp.n_reports ?? 0,
    tier: 1,
  }));

  const modeMeta: Record<string, { image: string; basis: string }> = {
    metro: { image: "/images/kolkata-metro-warm.jpg", basis: tCommon("perPerson") },
    city_bus: { image: "/images/mode-city-bus.jpg", basis: tCommon("perPerson") },
    toto: { image: "/images/mode-toto.jpg", basis: tCommon("perPerson") },
    shared_auto: { image: "/images/mode-auto.jpg", basis: tCommon("perPerson") },
    ferry: { image: "/images/kolkata-ferry-warm.jpg", basis: tCommon("perPerson") },
    yellow_taxi: { image: "/images/kolkata-heritage-warm.jpg", basis: tCommon("perVehicle") },
    local_train: { image: "/images/kolkata-metro-warm.jpg", basis: tCommon("perPerson") },
    auto: { image: "/images/mode-auto.jpg", basis: tCommon("perVehicle") },
    app_cab: { image: "/images/kolkata-heritage-warm.jpg", basis: tCommon("perVehicle") },
  };

  const liveModeRanges = coverage?.mode_ranges ?? [];
  const modeGuide = liveModeRanges
    .filter((m) => m.mode in modeMeta)
    .slice(0, 6)
    .map((m) => ({
      key: m.mode as "metro" | "city_bus" | "toto" | "shared_auto" | "ferry" | "yellow_taxi" | "local_train" | "auto" | "app_cab",
      image: modeMeta[m.mode].image,
      basis: modeMeta[m.mode].basis,
      typical: formatRupeeRangeLabel(m.min_fare, m.max_fare) ?? "—",
    }));

  const tips = [
    { num: "01", title: t("tip1Title"), body: t("tip1Body") },
    { num: "02", title: t("tip2Title"), body: t("tip2Body") },
    { num: "03", title: t("tip3Title"), body: t("tip3Body") },
  ];

  return (
    <main className="overflow-x-clip bg-[#efeae2] pb-16">
      {/* Framed Scenic Hero Header */}
      <section className="px-3 pt-4 sm:px-5 lg:px-8">
        <div className="page-enter relative mx-auto w-full overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] px-5 pb-20 pt-8 shadow-[0_24px_64px_-24px_rgba(24,24,27,0.2)] sm:px-8 sm:pb-24 sm:pt-10 lg:px-10">
          <img
            src="/images/kolkata-metro-warm.jpg"
            alt=""
            width={1600}
            height={900}
            className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-right"
          />
          <div aria-hidden="true" className="editorial-hero-scrim absolute inset-0" />
          <div className="relative z-10 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#8a6536]">
              {tHome("eyebrow")}
            </p>
            <h1
              id="search-heading"
              className="text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-5xl [text-wrap:balance]"
            >
              {t("headline")}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-zinc-700 sm:text-base [text-wrap:pretty]">
              {t("subtitle")}
            </p>
          </div>
        </div>
      </section>

      {/* Main Search Form Card */}
      <section
        id="route-planner"
        ref={plannerRef}
        className="relative z-20 mx-auto -mt-12 w-full px-3 sm:-mt-14 sm:px-6 lg:px-12"
      >
        <search>
          <form onSubmit={handleSubmit} aria-labelledby="search-heading">
            <div className="surface-elevated overflow-visible rounded-[28px] border border-white/90 bg-white/95 p-4 shadow-[0_24px_60px_-24px_rgba(24,24,27,0.22)] backdrop-blur-md sm:p-5 lg:p-6">
              {/* Header Bar: Segmented Preference Control + Live DB Badge + Filters */}
              <div className="mb-4 flex flex-col gap-3 sm:mb-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  <fieldset className="grid w-full grid-cols-3 gap-1 rounded-2xl border border-stone-200/80 bg-[#f3eee5] p-1 sm:inline-flex sm:w-auto">
                    <legend className="sr-only">{t("preferenceLabel")}</legend>
                    {PREF_TABS.map((opt) => {
                      const active = preference === opt.value;
                      return (
                        <label
                          key={opt.value}
                          className={`tap-target inline-flex min-h-[38px] cursor-pointer items-center justify-center rounded-xl px-2 py-1.5 text-xs font-bold transition sm:px-4 sm:text-sm ${
                            active
                              ? "bg-zinc-900 text-white shadow-[0_4px_12px_-4px_rgba(24,24,27,0.45)]"
                              : "text-zinc-600 hover:bg-white/60 hover:text-zinc-950"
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
                          <span className="truncate">{t(opt.key)}</span>
                        </label>
                      );
                    })}
                  </fieldset>

                  {coverage ? (
                    <div className="hidden items-center gap-2 rounded-full border border-stone-200/80 bg-[#faf8f4] px-3.5 py-1.5 text-xs font-semibold text-zinc-600 lg:inline-flex">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.18)]" />
                      <span className="tabular-nums text-zinc-900">{coverage.stops_count}</span>
                      <span>{tHome("statStops")}</span>
                      <span aria-hidden="true" className="text-stone-300">·</span>
                      <span className="tabular-nums text-zinc-900">{coverage.legs_count}</span>
                      <span>{tHome("statLegs")}</span>
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  aria-expanded={filtersOpen}
                  aria-controls="search-advanced-filters"
                  onClick={() => setFiltersOpen((open) => !open)}
                  className={`hidden min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold shadow-sm transition sm:inline-flex ${
                    filtersOpen || activeFilterCount > 0
                      ? "border-[#8a6536]/35 bg-[#f4ece0] text-[#8a6536]"
                      : "border-stone-200/90 bg-[#faf8f4] text-zinc-800 hover:border-zinc-400 hover:bg-white"
                  }`}
                >
                  <svg
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-[#8a6536]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  >
                    <path d="M4 6h16M7 12h10M10 18h4" />
                  </svg>
                  <span>{t("filtersToggle")}</span>
                  {activeFilterCount > 0 ? (
                    <span className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-zinc-900 px-1.5 text-[10px] font-bold text-white">
                      {activeFilterCount}
                    </span>
                  ) : null}
                  <span aria-hidden="true" className="text-[10px] text-zinc-500">
                    {filtersOpen ? "▲" : "▼"}
                  </span>
                </button>
              </div>

              {/* Unified Inline Route Ticket Capsule (Razor-Aligned on Desktop, Connected Rail on Mobile) */}
              <div className="rounded-2xl border border-stone-200/90 bg-[#faf8f4] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] sm:p-4 lg:p-4">
                <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.45fr)_auto_minmax(0,1.45fr)_minmax(130px,0.75fr)_auto] lg:items-start lg:gap-3">
                  {/* From */}
                  <div className="flex min-w-0 gap-3 lg:block">
                    <div
                      aria-hidden="true"
                      className="flex flex-col items-center pt-8 lg:hidden"
                    >
                      <span className="h-3 w-3 shrink-0 rounded-full border-[2.5px] border-zinc-900 bg-white shadow-sm" />
                      <span className="my-1 w-px flex-1 border-l-[1.5px] border-dashed border-[#8a6536]/45" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <PlaceInput
                        label={t("fromLabel")}
                        placeholder={t("fromPlaceholder")}
                        value={origin}
                        onSelect={(place) => {
                          setOrigin(place);
                          if (errorMsg) setErrorMsg(null);
                        }}
                        showGps
                      />
                    </div>
                  </div>

                  {/* Swap Divider / Button */}
                  <div className="relative flex items-center pl-6 lg:mt-[36px] lg:justify-center lg:pl-0">
                    <div
                      aria-hidden="true"
                      className="h-px flex-1 bg-stone-200/90 lg:hidden"
                    />
                    <button
                      type="button"
                      onClick={handleSwapPlaces}
                      aria-label={t("swapPlaces")}
                      title={t("swapPlaces")}
                      className="tap-target group -my-2 ml-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-stone-200/90 bg-white text-zinc-800 shadow-[0_6px_16px_-6px_rgba(24,24,27,0.2)] transition hover:border-zinc-900 hover:bg-zinc-900 hover:text-white active:scale-95 lg:my-0 lg:ml-0 lg:h-11 lg:w-11"
                    >
                      <svg
                        aria-hidden="true"
                        className="h-4 w-4 transition-transform duration-300 group-hover:rotate-180"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                      >
                        <path
                          d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  </div>

                  {/* To */}
                  <div className="flex min-w-0 gap-3 lg:block">
                    <div
                      aria-hidden="true"
                      className="flex flex-col items-center pt-8 lg:hidden"
                    >
                      <span className="inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-full bg-[#8a6536] ring-4 ring-[#8a6536]/15" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <PlaceInput
                        label={t("toLabel")}
                        placeholder={t("toPlaceholder")}
                        value={destination}
                        onSelect={(place) => {
                          setDestination(place);
                          if (errorMsg) setErrorMsg(null);
                        }}
                      />
                    </div>
                  </div>

                  {/* Travellers + Mobile Filter Trigger */}
                  <div className="grid min-w-0 grid-cols-12 items-end gap-3 pt-1 lg:block lg:pt-0">
                    <div className="col-span-7 min-w-0">
                      <GroupSizeStepper value={groupSize} onChange={setGroupSize} />
                    </div>
                    <div className="col-span-5 min-w-0 sm:hidden">
                      <button
                        type="button"
                        aria-expanded={filtersOpen}
                        aria-controls="search-advanced-filters"
                        onClick={() => setFiltersOpen((open) => !open)}
                        className={`inline-flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold shadow-[0_1px_2px_rgba(24,24,27,0.03)] transition ${
                          filtersOpen || activeFilterCount > 0
                            ? "border-[#8a6536]/35 bg-[#f4ece0] text-[#8a6536]"
                            : "border-stone-200/90 bg-white text-zinc-800"
                        }`}
                      >
                        <svg
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 text-[#8a6536]"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        >
                          <path d="M4 6h16M7 12h10M10 18h4" />
                        </svg>
                        <span className="truncate">{t("filtersToggle")}</span>
                        {activeFilterCount > 0 ? (
                          <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-zinc-900 px-1 text-[10px] font-bold text-white">
                            {activeFilterCount}
                          </span>
                        ) : null}
                      </button>
                    </div>
                  </div>

                  {/* Inline Primary Submit Button */}
                  <div className="pt-1 lg:mt-[34px] lg:pt-0">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="tap-target inline-flex min-h-[50px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-7 py-3 text-sm font-bold text-white shadow-[0_12px_28px_-10px_rgba(24,24,27,0.48)] transition hover:bg-zinc-800 active:scale-[0.99] disabled:opacity-60 lg:min-h-[48px] lg:rounded-xl lg:px-8"
                    >
                      {submitting ? (
                        <ButtonSpinner />
                      ) : (
                        <svg
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                        >
                          <circle cx="11" cy="11" r="7" />
                          <path d="M21 21l-4.35-4.35" strokeLinecap="round" />
                        </svg>
                      )}
                      <span className="whitespace-nowrap">{t("submit")}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Expandable Advanced Search Filters */}
              {filtersOpen ? (
                <div
                  id="search-advanced-filters"
                  className="mt-4 space-y-4 rounded-2xl border border-stone-200/80 bg-[#f6f3ee]/85 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <fieldset className="space-y-1.5">
                      <legend className="text-xs font-bold uppercase tracking-wider text-zinc-600">
                        {t("maxTransfersLabel")}
                      </legend>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { value: null, label: t("transfersAny") },
                            { value: 0, label: t("transfersDirect") },
                            { value: 1, label: t("transfersOne") },
                            { value: 2, label: t("transfersTwo") },
                          ] as const
                        ).map((opt) => {
                          const selected = maxTransfers === opt.value;
                          return (
                            <button
                              key={String(opt.value)}
                              type="button"
                              onClick={() => setMaxTransfers(opt.value)}
                              className={`min-h-[36px] rounded-full border px-3.5 text-xs font-semibold transition ${
                                selected
                                  ? "border-zinc-900 bg-zinc-900 text-white"
                                  : "border-stone-200 bg-white text-zinc-700 hover:border-zinc-400"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    {activeFilterCount > 0 ? (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="text-xs font-bold text-[#8a6536] underline hover:text-zinc-900"
                      >
                        {t("clearFilters")}
                      </button>
                    ) : null}
                  </div>

                  <fieldset className="space-y-1.5">
                    <legend className="text-xs font-bold uppercase tracking-wider text-zinc-600">
                      {t("avoidModesLabel")}
                    </legend>
                    <div className="flex flex-wrap gap-1.5">
                      {AVOIDABLE_MODES.map((mode) => {
                        const selected = avoidModes.includes(mode);
                        return (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => toggleAvoidMode(mode)}
                            className={`min-h-[36px] rounded-full border px-3.5 text-xs font-semibold transition ${
                              selected
                                ? "border-[#8a6536] bg-[#8a6536] text-white"
                                : "border-stone-200 bg-white text-zinc-700 hover:border-zinc-400"
                            }`}
                          >
                            {tModes.has(mode) ? tModes(mode) : mode}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                </div>
              ) : null}

              {errorMsg ? (
                <p
                  ref={errorRef}
                  tabIndex={-1}
                  role="alert"
                  className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
                >
                  {errorMsg}
                </p>
              ) : null}
            </div>
          </form>
        </search>

        {/* Live Major Hubs Quick-Pick */}
        {hubs.length > 0 ? (
          <section className="mt-12 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
                  {t("hubsQuickEyebrow")}
                </p>
                <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900">
                  {t("hubsQuickTitle")}
                </h2>
                <p className="text-sm text-zinc-600">{t("hubsQuickSubtitle")}</p>
              </div>
              <Link
                to="/hubs"
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-zinc-900 shadow-sm transition hover:bg-stone-50"
              >
                <span>{tHome("corridorsLink")}</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {hubs.map((hub) => (
                <article
                  key={hub.id}
                  className="editorial-card flex flex-col justify-between gap-4 rounded-[24px] border border-white/80 bg-white p-5 shadow-sm"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-extrabold text-zinc-900">
                        {pickStopName(hub, locale)}
                      </h3>
                      <span className="shrink-0 rounded-full border border-stone-200 bg-[#f6f3ee] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-700">
                        {hub.type.replace(/_/g, " ")}
                      </span>
                    </div>
                    {hub.landmark_hint ? (
                      <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600">
                        {hub.landmark_hint}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => applyHub("origin", hub)}
                      className="tap-target flex-1 rounded-full bg-zinc-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-zinc-800"
                    >
                      {t("setAsFrom")}
                    </button>
                    <button
                      type="button"
                      onClick={() => applyHub("destination", hub)}
                      className="tap-target flex-1 rounded-full border border-stone-300 bg-[#f6f3ee] px-3.5 py-2 text-xs font-bold text-zinc-900 transition hover:bg-white"
                    >
                      {t("setAsTo")}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {/* Curated Popular Corridors Grid */}
        <section className="mt-12 space-y-5">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
              {t("corridorsSectionEyebrow")}
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900">
              {t("corridorsSectionTitle")}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {popularCorridors.map((item, idx) => (
              <Link
                key={item.slug}
                to={`/route/${item.slug}`}
                className={`editorial-card page-enter stagger-${idx + 1} group flex flex-col overflow-hidden rounded-[24px] border border-white/80 bg-white shadow-sm`}
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-stone-200">
                  <img
                    src={item.image}
                    alt={item.title}
                    width={640}
                    height={400}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-zinc-950/65 via-transparent to-transparent"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-3 right-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-sm font-bold text-zinc-900 shadow-sm transition group-hover:bg-zinc-900 group-hover:text-white"
                  >
                    →
                  </span>
                </div>
                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-2">
                    <TierBadge tier={item.tier} />
                    <h3 className="text-sm font-extrabold text-zinc-900 group-hover:text-[#8a6536]">
                      {item.title}
                    </h3>
                    <p className="line-clamp-2 text-xs text-zinc-600">{item.desc}</p>
                    <ConfidenceBadge
                      confidence={item.confidence}
                      nReports={item.nReports}
                      showReportCount={item.confidence !== "official"}
                    />
                  </div>
                  <p className="border-t border-stone-100 pt-2.5 text-sm font-extrabold tabular-nums text-[#8a6536]">
                    {item.fare}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Fare Basis Mode Guide */}
        <section className="mt-12 space-y-5">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
              {t("modesGuideEyebrow")}
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900">
              {t("modesGuideTitle")}
            </h2>
            <p className="max-w-2xl text-sm text-zinc-600">{t("modesGuideSubtitle")}</p>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
            {modeGuide.map((m) => (
              <div
                key={m.key}
                className="editorial-card group overflow-hidden rounded-[20px] border border-white/80 bg-white text-center shadow-sm"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-stone-200">
                  <img
                    src={m.image}
                    alt={tModes(m.key)}
                    width={480}
                    height={360}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
                  />
                </div>
                <div className="space-y-1 p-3">
                  <p className="text-sm font-extrabold text-zinc-900">{tModes(m.key)}</p>
                  <p className="text-xs font-bold tabular-nums text-[#8a6536]">{m.typical}</p>
                  <span className="inline-block rounded-full bg-[#f6f3ee] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-600">
                    {m.basis}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Smart Search Tips */}
        <section className="mt-12 space-y-5">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
              {t("tipsEyebrow")}
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900">
              {t("tipsTitle")}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {tips.map((tip) => (
              <article
                key={tip.num}
                className="editorial-card space-y-3 rounded-[24px] border border-stone-200/80 bg-white p-6 shadow-sm"
              >
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-zinc-900 text-xs font-extrabold tabular-nums text-white">
                  {tip.num}
                </span>
                <h3 className="text-base font-extrabold text-zinc-900">{tip.title}</h3>
                <p className="text-sm leading-relaxed text-zinc-600">{tip.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Missing Stand / Contribute Banner */}
        <section className="relative mt-12 overflow-hidden rounded-[28px] bg-zinc-900 p-7 text-white shadow-xl sm:p-10">
          <img
            src="/images/kolkata-ferry-warm.jpg"
            alt=""
            width={1200}
            height={480}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover opacity-20"
          />
          <div className="relative z-10 flex flex-col items-start justify-between gap-5 md:flex-row md:items-center">
            <div className="max-w-xl space-y-1.5">
              <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                {t("missingBannerTitle")}
              </h2>
              <p className="text-sm leading-relaxed text-zinc-300">{t("missingBannerBody")}</p>
            </div>
            <Link
              to="/contribute"
              className="tap-target inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-bold text-zinc-900 shadow-md transition hover:bg-stone-100"
            >
              <span>{t("missingBannerCta")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>
      </section>
    </main>
  );
}
