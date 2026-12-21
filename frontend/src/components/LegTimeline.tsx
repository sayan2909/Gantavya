import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import type { JourneyLeg } from "@/lib/api";
import { divideForGroup, formatFareRange, formatRupees, pickStopName } from "@/lib/format";
import { getDataSaverMode } from "@/lib/offline";

interface LegTimelineProps {
  legs: JourneyLeg[];
  groupSize: 1 | 2 | 3 | 4;
}

export function LegTimeline({ legs, groupSize }: LegTimelineProps) {
  const locale = useLocale();
  const t = useTranslations("journey");
  const tCommon = useTranslations("common");
  const tModes = useTranslations("modes");
  const [dataSaver, setDataSaver] = useState(false);

  useEffect(() => {
    setDataSaver(getDataSaverMode());
    const handler = () => setDataSaver(getDataSaverMode());
    window.addEventListener("gantavya-data-saver-change", handler);
    return () => window.removeEventListener("gantavya-data-saver-change", handler);
  }, []);

  return (
    <section className="surface-card space-y-4 rounded-[24px] border border-stone-200/80 bg-white p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8a6536]">
            {t("directions")}
          </p>
          <h2 className="text-base font-extrabold text-zinc-900">{t("directions")}</h2>
        </div>
        <span className="rounded-full border border-stone-200 bg-[#f6f3ee] px-3 py-1 text-xs font-bold text-zinc-700">
          {legs.length} {legs.length === 1 ? "step" : "steps"}
        </span>
      </div>

      <ol className="relative space-y-4">
        {legs.map((leg, idx) => {
          const fare = leg.fare;
          const range = fare ? formatFareRange(fare.low, fare.high) : null;
          const perPersonMed =
            fare && fare.median !== null
              ? divideForGroup(fare.median, fare.basis, groupSize)
              : null;
          const isLast = idx === legs.length - 1;

          return (
            <li key={`${leg.leg_id ?? leg.mode}-${idx}`} className="relative flex gap-4">
              {/* Vertical Timeline Rail */}
              <div className="flex flex-col items-center pt-1">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-extrabold tabular-nums text-white shadow-sm ring-4 ring-[#f6f3ee]">
                  {idx + 1}
                </span>
                {!isLast ? (
                  <span
                    aria-hidden="true"
                    className="mt-2 w-0.5 flex-1 border-l-2 border-dashed border-stone-300"
                  />
                ) : null}
              </div>

              {/* Step Content Card */}
              <div className="min-w-0 flex-1 space-y-3 rounded-2xl border border-stone-200/80 bg-[#f6f3ee]/60 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-bold text-zinc-900 shadow-sm">
                      {tModes.has(leg.mode) ? tModes(leg.mode as never) : leg.mode}
                    </span>
                    <span className="text-xs font-semibold text-zinc-600">
                      {tCommon("minutes", { count: leg.minutes })}
                      {leg.wait_minutes > 0
                        ? ` · ${tCommon("waitMinutes", { count: leg.wait_minutes })}`
                        : ""}
                    </span>
                  </div>

                  {fare ? (
                    <ConfidenceBadge
                      confidence={fare.confidence}
                      nReports={fare.n_reports}
                      showReportCount={fare.confidence !== "official"}
                    />
                  ) : null}
                </div>

                <div className="space-y-1">
                  <p className="text-base font-extrabold tracking-tight text-zinc-900">
                    {pickStopName(leg.from, locale)}{" "}
                    <span aria-hidden="true" className="text-[#8a6536]">
                      →
                    </span>{" "}
                    {pickStopName(leg.to, locale)}
                  </p>
                  {leg.from.landmark_hint ? (
                    <p className="text-xs leading-relaxed text-zinc-600">
                      {leg.from.landmark_hint}
                    </p>
                  ) : null}
                  {leg.schedule_note ? (
                    <p className="inline-flex items-center rounded-full border border-stone-200 bg-white px-3 py-1 text-[11px] font-semibold text-zinc-700">
                      {leg.schedule_note}
                    </p>
                  ) : null}
                </div>

                {fare && fare.median !== null ? (
                  <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-stone-200/70 bg-white px-3.5 py-2.5 text-sm">
                    <p className="font-extrabold tabular-nums text-zinc-900">
                      {tCommon("approx", { amount: formatRupees(fare.median) })}{" "}
                      <span className="text-xs font-medium text-zinc-500">
                        {fare.basis === "per_vehicle" ? tCommon("perVehicle") : tCommon("perPerson")}
                      </span>
                    </p>
                    {range ? (
                      <p className="text-xs font-medium tabular-nums text-zinc-500">
                        {tCommon("range", { low: range.low, high: range.high })}
                      </p>
                    ) : null}
                    {fare.basis === "per_vehicle" && perPersonMed !== null ? (
                      <p className="w-full text-xs font-semibold text-[#8a6536]">
                        {tCommon("perPersonAtGroup", {
                          amount: formatRupees(perPersonMed),
                          count: groupSize,
                        })}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {leg.directions.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-800">
                    {leg.directions.map((step, stepIdx) => (
                      <li key={stepIdx}>{step}</li>
                    ))}
                  </ul>
                ) : null}

                {!dataSaver && leg.photo_url ? (
                  <div className="overflow-hidden rounded-xl border border-stone-200">
                    <img
                      src={leg.photo_url}
                      alt={pickStopName(leg.from, locale)}
                      width={640}
                      height={360}
                      loading="lazy"
                      className="h-44 w-full object-cover"
                    />
                  </div>
                ) : null}

                {leg.from.id ? (
                  <div className="pt-1">
                    <Link
                      to={`/stop/${encodeURIComponent(leg.from.id)}`}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 text-xs font-bold text-zinc-900 shadow-sm transition hover:border-zinc-900 hover:text-[#8a6536]"
                    >
                      <span>
                        {t("stopDetailsLink")}: {pickStopName(leg.from, locale)}
                      </span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
