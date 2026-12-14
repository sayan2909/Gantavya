"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { DataSaverToggle } from "@/components/DataSaverToggle";
import { JourneyGuideView } from "@/components/JourneyGuideView";
import { deleteMyTrip } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRupees, pickStopName } from "@/lib/format";
import {
  deleteSavedTripOffline,
  listSavedTripsOffline,
  type SavedTripEntry,
} from "@/lib/offline";

export default function SavedTripsPage() {
  const t = useTranslations("pwa");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { user } = useAuth();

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
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-ink">{t("tripsTitle")}</h1>
        <DataSaverToggle />
      </div>

      {loading ? (
        <div className="h-32 animate-pulse rounded-2xl bg-surface-muted" />
      ) : trips.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface p-5 text-sm text-ink-muted">
          {t("tripsEmpty")}
        </p>
      ) : (
        <ul className="space-y-3">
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
                className="space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-ink">{routeTitle}</h2>
                    <p className="text-xs text-ink-muted">
                      {tCommon("minutes", { count: entry.journey.total_minutes })}
                      {entry.journey.fare.true_cost !== null
                        ? ` · ${tCommon("approx", { amount: formatRupees(entry.journey.fare.true_cost) })}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedHash(expanded ? null : entry.snapshotHash)
                      }
                      className="tap-target rounded-xl border border-border bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink"
                    >
                      {expanded ? t("hideGuide") : t("openGuide")}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(entry)}
                      className="tap-target rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800"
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
