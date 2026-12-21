import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { FareBreakdown } from "@/components/FareBreakdown";
import { LegTimeline } from "@/components/LegTimeline";
import { ShareButton } from "@/components/ShareButton";
import { TierBadge } from "@/components/TierBadge";
import { TripFeedbackSheet } from "@/components/TripFeedbackSheet";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { saveMyTrip, type Journey } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRupees, pickStopName } from "@/lib/format";
import {
  deleteSavedTripOffline,
  computeJourneySnapshotHash,
  isTripSavedOffline,
  saveTripOffline,
} from "@/lib/offline";

const LazyMapView = lazy(() => import("@/components/MapView"));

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
  const locale = useLocale();
  const t = useTranslations("journey");
  const tCommon = useTranslations("common");
  const tHome = useTranslations("home");
  const { user } = useAuth();
  const [saved, setSaved] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    isTripSavedOffline(journey).then(setSaved);
    setShareUrl(null);
    setCopied(false);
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

  async function handleCopyShare() {
    if (!shareUrl || !navigator.clipboard) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  const firstLeg = journey.legs[0];
  const lastLeg = journey.legs[journey.legs.length - 1];
  const originName = firstLeg ? pickStopName(firstLeg.from, locale) : "";
  const destName = lastLeg ? pickStopName(lastLeg.to, locale) : "";
  const totalReports = journey.legs.reduce((sum, leg) => sum + (leg.fare?.n_reports ?? 0), 0);
  const reliabilityPct = Math.round(journey.reliability * 100);
  const whatsappHref = shareUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `${t("shareText", { minutes: journey.total_minutes })} ${shareUrl}`,
      )}`
    : null;

  return (
    <div className="space-y-6">
      {/* Editorial Journey Summary Hero */}
      <header className="page-enter relative overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-8 lg:p-10">
        <img
          src="/images/kolkata-metro-warm.jpg"
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim absolute inset-0" />

        <div className="relative z-10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/search"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-stone-200/80 bg-white/85 px-3.5 text-xs font-bold text-zinc-800 shadow-sm backdrop-blur-sm transition hover:bg-white"
            >
              <span aria-hidden="true">←</span>
              <span>{t("backToResults")}</span>
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <TierBadge tier={journey.tier} />
              <ConfidenceBadge
                confidence={journey.fare.confidence}
                nReports={totalReports}
                showReportCount={journey.fare.confidence !== "official"}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
              {t("title")}
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl [text-wrap:balance]">
              {originName && destName ? (
                <>
                  <span>{originName}</span>{" "}
                  <span aria-hidden="true" className="text-[#8a6536]">
                    →
                  </span>{" "}
                  <span>{destName}</span>
                </>
              ) : (
                t("title")
              )}
            </h1>
          </div>

          {/* 4-KPI Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:max-w-3xl">
            <div className="rounded-2xl border border-white/80 bg-white/85 px-4 py-3 shadow-sm backdrop-blur-md">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                {t("trueCost")}
              </p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-zinc-900">
                {journey.fare.true_cost !== null ? formatRupees(journey.fare.true_cost) : "—"}
              </p>
            </div>
            <div className="rounded-2xl border border-white/80 bg-white/85 px-4 py-3 shadow-sm backdrop-blur-md">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                {t("title")}
              </p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-zinc-900">
                {tCommon("minutes", { count: journey.total_minutes })}
              </p>
            </div>
            <div className="rounded-2xl border border-white/80 bg-white/85 px-4 py-3 shadow-sm backdrop-blur-md">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                {tCommon("transfers", { count: journey.transfers })}
              </p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-[#8a6536]">
                {journey.legs.length} {journey.legs.length === 1 ? "leg" : "legs"}
              </p>
            </div>
            <div className="rounded-2xl border border-white/80 bg-white/85 px-4 py-3 shadow-sm backdrop-blur-md">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                {tCommon("reliability", { percent: reliabilityPct })}
              </p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-emerald-800">
                {reliabilityPct}%
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Balanced 2-Column Editorial Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Sticky Column: Fare Breakdown, Uniform Actions, Contribute Card */}
        <div className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
          <FareBreakdown journey={journey} />

          {/* Clean Uniform Action Toolbar */}
          <section className="surface-card space-y-3 rounded-[24px] border border-stone-200/80 bg-white p-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={handleToggleSave}
                className={`tap-target inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                  saved
                    ? "border-emerald-700 bg-emerald-50 text-emerald-900"
                    : "border-stone-200 bg-[#f6f3ee] text-zinc-900 hover:border-zinc-900 hover:bg-white"
                }`}
              >
                <svg
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill={saved ? "currentColor" : "none"}
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M6 3a2 2 0 0 0-2 2v16l8-4 8 4V5a2 2 0 0 0-2-2H6z" />
                </svg>
                <span className="truncate">{saved ? t("savedTrip") : t("saveTrip")}</span>
              </button>

              <ShareButton journey={journey} hideTray onShareUrl={setShareUrl} />

              <TripFeedbackSheet journey={journey} searchId={searchId} />
            </div>

            {shareUrl ? (
              <div className="bento-fade-in flex flex-wrap gap-2 rounded-2xl border border-stone-200/80 bg-[#f6f3ee] p-2.5">
                {whatsappHref ? (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tap-target inline-flex min-h-[40px] flex-1 items-center justify-center rounded-full bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-800"
                  >
                    {t("shareWhatsapp")}
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="tap-target inline-flex min-h-[40px] flex-1 items-center justify-center rounded-full border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-900 transition hover:bg-stone-50"
                >
                  {copied ? t("copied") : t("copyLink")}
                </button>
              </div>
            ) : null}
          </section>

          {/* Dark Editorial Community Prompt Card */}
          <Link
            to="/contribute"
            className="editorial-card group flex items-center justify-between gap-4 rounded-[24px] border border-stone-200/80 bg-zinc-900 p-5 text-white shadow-lg"
          >
            <div className="flex items-center gap-3.5">
              <img
                src="/images/kolkata-ferry-warm.jpg"
                alt=""
                width={64}
                height={64}
                loading="lazy"
                className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-white/25"
              />
              <div>
                <p className="text-sm font-bold text-white">{tHome("promoTitle")}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-zinc-300">
                  {tHome("promoSubtitle")}
                </p>
              </div>
            </div>
            <span
              aria-hidden="true"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-zinc-900 transition group-hover:scale-105"
            >
              ↗
            </span>
          </Link>
        </div>

        {/* Right Main Column: Interactive Map + Step-by-Step Timeline */}
        <div className="space-y-5 lg:col-span-7">
          <Suspense
            fallback={
              <div className="h-72 animate-pulse rounded-[24px] bg-stone-200/70 sm:h-80" />
            }
          >
            <LazyMapView legs={journey.legs} />
          </Suspense>

          <LegTimeline legs={journey.legs} groupSize={groupSize} />
        </div>
      </div>
    </div>
  );
}
