"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { FareBreakdown } from "@/components/FareBreakdown";
import { LegTimeline } from "@/components/LegTimeline";
import { ShareButton } from "@/components/ShareButton";
import { TierBadge } from "@/components/TierBadge";
import { TripFeedbackSheet } from "@/components/TripFeedbackSheet";
import { saveMyTrip, type Journey } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  deleteSavedTripOffline,
  computeJourneySnapshotHash,
  isTripSavedOffline,
  saveTripOffline,
} from "@/lib/offline";

const DynamicMapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />,
});

interface JourneyGuideViewProps {
  journey: Journey;
  searchId?: string;
  groupSize?: 1 | 2 | 3 | 4;
}

export function JourneyGuideView({
  journey,
  searchId,
  groupSize = 1,
}: JourneyGuideViewProps) {
  const t = useTranslations("journey");
  const tCommon = useTranslations("common");
  const { user } = useAuth();
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    isTripSavedOffline(journey).then(setSaved);
  }, [journey]);

  async function handleToggleSave() {
    const hash = computeJourneySnapshotHash(journey);
    if (saved) {
      await deleteSavedTripOffline(hash);
      setSaved(false);
    } else {
      let serverId: string | undefined;
      if (user) {
        try {
          const uploaded = await saveMyTrip(journey, hash);
          serverId = uploaded.id;
        } catch {
          // still save offline
        }
      }
      await saveTripOffline(journey, serverId);
      setSaved(true);
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2 rounded-3xl bg-gradient-to-r from-[#061838] via-[#0d2f6b] to-[#134291] p-6 text-white shadow-lg sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {t("title")}
          </h1>
          <TierBadge tier={journey.tier} />
        </div>
        <p className="text-sm font-medium text-blue-100">
          {tCommon("minutes", { count: journey.total_minutes })} ·{" "}
          {tCommon("transfers", { count: journey.transfers })} ·{" "}
          {tCommon("reliability", { percent: Math.round(journey.reliability * 100) })}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-5 lg:col-span-5">
          <FareBreakdown journey={journey} />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <button
              type="button"
              onClick={handleToggleSave}
              className={`tap-target rounded-full border px-4 py-2.5 text-sm font-semibold transition ${
                saved
                  ? "border-emerald-700 bg-emerald-50 text-emerald-900"
                  : "border-slate-200 bg-white text-ink hover:bg-surface-muted"
              }`}
            >
              {saved ? t("savedTrip") : t("saveTrip")}
            </button>
            <ShareButton journey={journey} />
            <TripFeedbackSheet journey={journey} searchId={searchId} />
          </div>

          <DynamicMapView legs={journey.legs} />
        </div>

        <div className="space-y-5 lg:col-span-7">
          <LegTimeline legs={journey.legs} groupSize={groupSize} />

          {journey.booking_links.length > 0 ? (
            <section className="surface-card space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-bold text-ink">{t("bookingLinks")}</h2>
              <div className="flex flex-wrap gap-2">
                {journey.booking_links.map((link) => (
                  <a
                    key={`${link.kind}-${link.label}`}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tap-target inline-flex items-center justify-center rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-ink transition hover:bg-blue-50 hover:text-[#1a65eb]"
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
