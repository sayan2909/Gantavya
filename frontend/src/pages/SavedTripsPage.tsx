import { useEffect, useState } from "react";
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-gradient-to-r from-[#061838] via-[#0d2f6b] to-[#134291] p-6 text-white shadow-lg sm:p-7">
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          {t("tripsTitle")}
        </h1>
        <DataSaverToggle />
      </div>

      {loading ? (
        <div className="h-32 animate-pulse rounded-3xl bg-surface-muted" />
      ) : trips.length === 0 ? (
        <p className="rounded-3xl border border-border bg-surface p-6 text-sm text-ink-muted shadow-sm">
          {t("tripsEmpty")}
        </p>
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
