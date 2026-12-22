import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { DataSaverToggle } from "@/components/DataSaverToggle";
import { JourneyGuideView } from "@/components/JourneyGuideView";
import { JourneyListSkeleton } from "@/components/LoadingUI";
import { TierBadge } from "@/components/TierBadge";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { deleteMyTrip } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRupees, pickStopName } from "@/lib/format";
import {
  deleteSavedTripOffline,
  listSavedTripsOffline,
  type SavedTripEntry,
} from "@/lib/offline";

const MODE_IMAGES: Record<string, string> = {
  metro: "/images/kolkata-metro-warm.jpg",
  local_train: "/images/kolkata-metro-warm.jpg",
  city_bus: "/images/mode-city-bus.jpg",
  toto: "/images/mode-toto.jpg",
  e_rickshaw: "/images/mode-toto.jpg",
  shared_auto: "/images/mode-auto.jpg",
  auto: "/images/mode-auto.jpg",
  ferry: "/images/kolkata-ferry-warm.jpg",
  yellow_taxi: "/images/kolkata-heritage-warm.jpg",
  app_cab: "/images/kolkata-heritage-warm.jpg",
};

function pickTripImage(entry: SavedTripEntry, index: number): string {
  const firstTransit = entry.journey.legs.find((l) => l.mode !== "walk") ?? entry.journey.legs[0];
  if (firstTransit && firstTransit.mode in MODE_IMAGES) {
    return MODE_IMAGES[firstTransit.mode];
  }
  const pool = [
    "/images/kolkata-metro-warm.jpg",
    "/images/kolkata-ferry-warm.jpg",
    "/images/kolkata-heritage-warm.jpg",
    "/images/mode-city-bus.jpg",
  ];
  return pool[index % pool.length];
}

export function SavedTripsPage() {
  const t = useTranslations("pwa");
  const tCommon = useTranslations("common");
  const tHome = useTranslations("home");
  const tModes = useTranslations("modes");
  const locale = useLocale();
  const { user } = useAuth();

  useEffect(() => {
    document.title = `${t("tripsTitle")} · Gantavya`;
  }, [t]);

  const [trips, setTrips] = useState<SavedTripEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedHash, setExpandedHash] = useState<string | null>(null);

  useEffect(() => {
    listSavedTripsOffline()
      .then(setTrips)
      .finally(() => setLoading(false));
  }, []);

  async function handleDelete(entry: SavedTripEntry) {
    const next = await deleteSavedTripOffline(entry.snapshotHash);
    setTrips(next);
    if (expandedHash === entry.snapshotHash) {
      setExpandedHash(null);
    }
    if (user && entry.serverId) {
      await deleteMyTrip(entry.serverId).catch(() => null);
    }
  }

  const summary = useMemo(() => {
    if (trips.length === 0) return null;
    const fares = trips
      .map((item) => item.journey.fare.true_cost)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const avgFare = fares.length > 0 ? fares.reduce((a, b) => a + b, 0) / fares.length : null;
    const avgMin = Math.round(
      trips.reduce((sum, item) => sum + item.journey.total_minutes, 0) / trips.length,
    );
    const totalLegs = trips.reduce((sum, item) => sum + item.journey.legs.length, 0);
    return { count: trips.length, avgFare, avgMin, totalLegs };
  }, [trips]);

  return (
    <main className="mx-auto w-full space-y-5 px-4 py-6 sm:px-6 lg:px-10 xl:px-14">
      {/* Compact Framed Scenic Hero Header */}
      <section className="page-enter relative overflow-hidden rounded-[26px] border border-white/85 bg-[#f6f3ee] p-6 shadow-[0_18px_44px_-22px_rgba(24,24,27,0.18)] sm:px-8 sm:py-7">
        <img
          src="/images/kolkata-ferry-warm.jpg"
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim-strong absolute inset-0" />

        <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
                Offline Itinerary Vault
              </p>
              {summary ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-white/90 px-2 py-0.5 text-[10px] font-bold text-emerald-800 shadow-sm backdrop-blur-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span className="tabular-nums">{summary.count}</span>
                  <span>{summary.count === 1 ? "route saved" : "routes saved"}</span>
                </span>
              ) : null}
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-zinc-900 sm:text-2xl">
              {t("tripsTitle")}
            </h1>
            <p className="max-w-lg text-xs text-zinc-700">
              Access your bookmarked journeys anytime — even without a mobile connection.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <DataSaverToggle />
            <Link
              to="/search"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-zinc-900 px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-zinc-800"
            >
              <svg
                aria-hidden="true"
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              <span>{tHome("openSearchCta")}</span>
            </Link>
          </div>
        </div>
      </section>

      {loading ? (
        <JourneyListSkeleton count={2} />
      ) : trips.length === 0 ? (
        <div className="page-enter grid grid-cols-1 overflow-hidden rounded-[28px] border border-white/80 bg-white shadow-sm md:grid-cols-12">
          <div className="relative min-h-[220px] md:col-span-5">
            <img
              src="/images/kolkata-heritage-warm.jpg"
              alt=""
              width={640}
              height={420}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="flex flex-col items-start justify-center gap-4 p-7 md:col-span-7">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
              Start Planning
            </p>
            <p className="text-base font-medium leading-relaxed text-zinc-700">
              {t("tripsEmpty")}
            </p>
            <Link
              to="/search"
              className="tap-target inline-flex items-center gap-2 rounded-full bg-zinc-900 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-zinc-800"
            >
              <span>{tHome("openSearchCta")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Compact KPI Summary Strip */}
          {summary ? (
            <section className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="editorial-card flex items-center justify-between rounded-2xl border border-white/85 bg-white px-4 py-3 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500 sm:text-[11px]">
                  Saved routes
                </p>
                <p className="text-lg font-extrabold tabular-nums text-zinc-900 sm:text-xl">
                  {summary.count}
                </p>
              </div>
              <div className="editorial-card flex items-center justify-between rounded-2xl border border-white/85 bg-white px-4 py-3 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500 sm:text-[11px]">
                  Avg. fare
                </p>
                <p className="text-lg font-extrabold tabular-nums text-[#8a6536] sm:text-xl">
                  {summary.avgFare !== null ? formatRupees(summary.avgFare) : "—"}
                </p>
              </div>
              <div className="editorial-card flex items-center justify-between rounded-2xl border border-white/85 bg-white px-4 py-3 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500 sm:text-[11px]">
                  Avg. time
                </p>
                <p className="text-lg font-extrabold tabular-nums text-zinc-900 sm:text-xl">
                  {tCommon("minutes", { count: summary.avgMin })}
                </p>
              </div>
            </section>
          ) : null}

          {/* Editorial Grid of Saved Trip Cards (Expanded guide spans full width) */}
          <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {trips.map((entry, idx) => {
              const firstLeg = entry.journey.legs[0];
              const lastLeg = entry.journey.legs[entry.journey.legs.length - 1];
              const originLabel = firstLeg ? pickStopName(firstLeg.from, locale) : "";
              const destLabel = lastLeg ? pickStopName(lastLeg.to, locale) : "";
              const routeTitle =
                originLabel && destLabel ? `${originLabel} → ${destLabel}` : entry.journey.id;
              const expanded = expandedHash === entry.snapshotHash;
              const totalReports = entry.journey.legs.reduce(
                (sum, l) => sum + (l.fare?.n_reports ?? 0),
                0,
              );
              const coverImg = pickTripImage(entry, idx);

              return (
                <li
                  key={entry.snapshotHash}
                  className={`flex flex-col rounded-[24px] border border-white/90 bg-white shadow-[0_14px_34px_-20px_rgba(24,24,27,0.18)] ${
                    expanded ? "md:col-span-2 xl:col-span-3" : "editorial-card"
                  }`}
                >
                  {expanded ? (
                    /* Expanded Header Strip above full-width JourneyGuideView */
                    <div className="flex flex-col gap-4 rounded-t-[24px] border-b border-stone-200/80 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                      <div className="flex min-w-0 items-center gap-4">
                        <img
                          src={coverImg}
                          alt=""
                          width={120}
                          height={80}
                          className="hidden h-16 w-24 shrink-0 rounded-xl object-cover sm:block"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <TierBadge tier={entry.journey.tier} />
                            <ConfidenceBadge
                              confidence={entry.journey.fare.confidence}
                              nReports={totalReports}
                              showReportCount={totalReports > 0}
                            />
                            {entry.journey.label ? (
                              <span className="rounded-full bg-[#f4ece0] px-2 py-0.5 text-[10px] font-bold text-[#8a6536]">
                                {entry.journey.label}
                              </span>
                            ) : null}
                          </div>
                          <h2 className="truncate text-lg font-extrabold tracking-tight text-zinc-900 sm:text-xl">
                            {routeTitle}
                          </h2>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                        <p className="mr-1 text-xl font-extrabold tabular-nums text-zinc-900">
                          {entry.journey.fare.true_cost !== null
                            ? formatRupees(entry.journey.fare.true_cost)
                            : "—"}
                        </p>
                        <button
                          type="button"
                          onClick={() => setExpandedHash(null)}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-zinc-900 bg-white px-4 py-1.5 text-xs font-bold text-zinc-900 transition hover:bg-stone-50"
                        >
                          <span>{t("hideGuide")}</span>
                          <span aria-hidden="true">↑</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(entry)}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-red-200 bg-white px-4 py-1.5 text-xs font-bold text-red-700 transition hover:border-red-400 hover:bg-red-50"
                        >
                          <svg
                            aria-hidden="true"
                            className="h-3.5 w-3.5"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                            <path d="M10 11v6M14 11v6" />
                          </svg>
                          <span>{t("deleteTrip")}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Crisp Vertical Card Layout */
                    <>
                      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-t-[24px] bg-stone-200">
                        <img
                          src={coverImg}
                          alt=""
                          width={640}
                          height={360}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-500 hover:scale-105"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-zinc-950/70 via-zinc-950/15 to-transparent"
                        />
                        <div className="absolute left-3.5 top-3.5 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-900 shadow-sm backdrop-blur-sm">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            Offline ready
                          </span>
                          {entry.journey.label ? (
                            <span className="rounded-full bg-zinc-900/85 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
                              {entry.journey.label}
                            </span>
                          ) : null}
                        </div>
                        <div className="absolute inset-x-4 bottom-3.5 flex items-end justify-between gap-2 text-white">
                          <h2 className="line-clamp-1 text-lg font-extrabold tracking-tight text-white drop-shadow-sm">
                            {routeTitle}
                          </h2>
                          <span className="shrink-0 rounded-xl bg-white/95 px-2.5 py-1 text-sm font-extrabold tabular-nums text-zinc-900 shadow-sm">
                            {entry.journey.fare.true_cost !== null
                              ? formatRupees(entry.journey.fare.true_cost)
                              : "—"}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-1 flex-col justify-between gap-4 p-4 sm:p-5">
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <TierBadge tier={entry.journey.tier} />
                            <ConfidenceBadge
                              confidence={entry.journey.fare.confidence}
                              nReports={totalReports}
                              showReportCount={totalReports > 0}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {entry.journey.legs.map((leg, legIdx) => (
                              <span
                                key={`${entry.snapshotHash}-leg-${legIdx}`}
                                className="inline-flex items-center gap-1.5"
                              >
                                {legIdx > 0 ? (
                                  <span aria-hidden="true" className="text-[11px] text-stone-400">
                                    →
                                  </span>
                                ) : null}
                                <span className="rounded-full border border-stone-200 bg-[#faf8f4] px-2.5 py-0.5 text-[11px] font-bold text-zinc-800">
                                  {tModes.has(leg.mode) ? tModes(leg.mode as never) : leg.mode}
                                </span>
                              </span>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-semibold text-zinc-500">
                            <span>{tCommon("minutes", { count: entry.journey.total_minutes })}</span>
                            <span aria-hidden="true" className="text-stone-300">·</span>
                            <span>
                              {entry.journey.transfers === 0
                                ? "Direct"
                                : `${entry.journey.transfers} ${entry.journey.transfers === 1 ? "transfer" : "transfers"}`}
                            </span>
                            <span aria-hidden="true" className="text-stone-300">·</span>
                            <span>{Math.round(entry.journey.reliability * 100)}% reliable</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 border-t border-stone-100 pt-3.5">
                          <button
                            type="button"
                            onClick={() => setExpandedHash(entry.snapshotHash)}
                            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-zinc-800"
                          >
                            <span>{t("openGuide")}</span>
                            <span aria-hidden="true">→</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(entry)}
                            aria-label={t("deleteTrip")}
                            title={t("deleteTrip")}
                            className="inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full border border-red-200 bg-white text-red-700 transition hover:border-red-400 hover:bg-red-50"
                          >
                            <svg
                              aria-hidden="true"
                              className="h-4 w-4"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.1"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                              <path d="M10 11v6M14 11v6" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {expanded ? (
                    <div className="rounded-b-[24px] bg-[#f6f3ee] p-4 sm:p-6">
                      <JourneyGuideView journey={entry.journey} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {/* Compact Explore More Strip */}
          <section className="flex flex-col items-start justify-between gap-3 rounded-[20px] border border-stone-200/80 bg-white/85 px-5 py-4 shadow-sm backdrop-blur-sm sm:flex-row sm:items-center">
            <div className="space-y-0.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8a6536]">
                Explore More
              </p>
              <h2 className="text-sm font-extrabold text-zinc-900 sm:text-base">
                Compare another route and save it for offline access
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/hubs"
                className="inline-flex min-h-[36px] items-center rounded-full border border-stone-300 bg-white px-4 py-1.5 text-xs font-bold text-zinc-900 transition hover:bg-stone-50"
              >
                {tHome("corridorsLink")}
              </Link>
              <Link
                to="/search"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-zinc-900 px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-zinc-800"
              >
                <span>{tHome("openSearchCta")}</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
