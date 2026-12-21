import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DataSaverToggle } from "@/components/DataSaverToggle";
import { JourneyGuideView } from "@/components/JourneyGuideView";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { deleteMyTrip } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRupees, pickStopName } from "@/lib/format";
import {
  deleteSavedTripOffline,
  listSavedTripsOffline,
  type SavedTripEntry,
} from "@/lib/offline";

export function SavedTripsPage() {
  const t = useTranslations("pwa");
  const tCommon = useTranslations("common");
  const tHome = useTranslations("home");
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

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <div className="page-enter relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-10">
        <img
          src="/images/kolkata-ferry-warm.jpg"
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim absolute inset-0" />
        <h1 className="relative z-10 text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">
          {t("tripsTitle")}
        </h1>
        <div className="relative z-10">
          <DataSaverToggle />
        </div>
      </div>

      {loading ? (
        <div className="h-32 animate-pulse rounded-3xl bg-surface-muted" />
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
        <ul className="space-y-4">
          {trips.map((entry) => {
            const firstLeg = entry.journey.legs[0];
            const lastLeg = entry.journey.legs[entry.journey.legs.length - 1];
            const routeTitle =
              firstLeg && lastLeg
                ? `${pickStopName(firstLeg.from, locale)} → ${pickStopName(lastLeg.to, locale)}`
                : entry.journey.id;
            const expanded = expandedHash === entry.snapshotHash;

            return (
              <li
                key={entry.snapshotHash}
                className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <h2 className="text-lg font-bold tracking-tight text-ink">{routeTitle}</h2>
                    <p className="text-xs font-medium text-ink-muted">
                      {tCommon("minutes", { count: entry.journey.total_minutes })}
                      {entry.journey.fare.true_cost !== null
                        ? ` · ${tCommon("approx", { amount: formatRupees(entry.journey.fare.true_cost) })}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedHash(expanded ? null : entry.snapshotHash)}
                      className="tap-target rounded-full border border-border bg-surface-muted px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-slate-200/70"
                    >
                      {expanded ? t("hideGuide") : t("openGuide")}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(entry)}
                      className="tap-target rounded-full border border-red-300 bg-red-50 px-4 py-1.5 text-xs font-semibold text-red-800 transition hover:bg-red-100"
                    >
                      {t("deleteTrip")}
                    </button>
                  </div>
                </div>

                {expanded ? <JourneyGuideView journey={entry.journey} /> : null}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
